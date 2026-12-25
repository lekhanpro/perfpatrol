import { Queue, UnrecoverableError, Worker } from 'bullmq';
import {
    AUDIT_QUEUE, SCHEDULE_QUEUE, parseAllowedHosts, type AuditJobData, type GuardOptions,
} from '@perf-patrol/core';
import { getPrisma } from '@perf-patrol/database';
import { startGuardProxy } from './guard-proxy';
import { runLighthouseInProcess } from './lighthouse-process';
import { failAudit, processAudit } from './process-audit';
import { queueDueProjects } from './schedule';

// ─── Configuration ───────────────────────────────────────────────
const connection = { url: process.env.REDIS_URL || 'redis://localhost:6379' };
const CONCURRENCY = Number(process.env.WORKER_CONCURRENCY) || 2;
const RATE_LIMIT_MAX = Number(process.env.RATE_LIMIT_MAX) || 5;
const RATE_LIMIT_DURATION = Number(process.env.RATE_LIMIT_DURATION) || 60_000;
const AUDIT_TIMEOUT = Number(process.env.AUDIT_TIMEOUT) || 180_000;
const SCHEDULE_CHECK_INTERVAL = 5 * 60_000;

const guard: GuardOptions = {
    allowedPrivateHosts: parseAllowedHosts(process.env.AUDIT_ALLOWED_PRIVATE_HOSTS),
};
const noSandbox = process.env.CHROME_NO_SANDBOX === '1';

const db = getPrisma();
const proxy = await startGuardProxy(guard);

// ─── Audits ──────────────────────────────────────────────────────
const auditWorker = new Worker<AuditJobData>(
    AUDIT_QUEUE,
    async (job) => {
        const isLastAttempt = job.attemptsMade + 1 >= (job.opts.attempts ?? 1);
        return processAudit(db, job.data.auditId, isLastAttempt, (url) =>
            runLighthouseInProcess(url, {
                proxyPort: proxy.port,
                timeoutMs: AUDIT_TIMEOUT,
                guard,
                noSandbox,
            }),
        );
    },
    {
        connection,
        concurrency: CONCURRENCY,
        limiter: { max: RATE_LIMIT_MAX, duration: RATE_LIMIT_DURATION },
    },
);

auditWorker.on('completed', (job, score) => {
    console.log(`Audit ${job.data.auditId}: ${score === null ? 'skipped' : `score ${score}`}`);
});

auditWorker.on('failed', (job, error) => {
    console.error(`Audit ${job?.data.auditId} failed (attempt ${job?.attemptsMade}):`, error.message);
    // Covers jobs that BullMQ gives up on without running them again, for example
    // after a worker has crashed on them repeatedly.
    if (job && (job.finishedOn || error instanceof UnrecoverableError)) {
        failAudit(db, job.data.auditId, error).catch(console.error);
    }
});

// ─── Schedule ────────────────────────────────────────────────────
// One repeating job shared by all workers, so extra workers add no extra audits.
const auditQueue = new Queue<AuditJobData>(AUDIT_QUEUE, { connection });
const scheduleQueue = new Queue(SCHEDULE_QUEUE, { connection });
const scheduleWorker = new Worker(
    SCHEDULE_QUEUE,
    async () => {
        const queued = await queueDueProjects(db, auditQueue, new Date());
        if (queued > 0) console.log(`Queued ${queued} scheduled audit(s)`);
    },
    { connection },
);
scheduleWorker.on('failed', (_job, error) => console.error('Schedule check failed:', error.message));

const logError = (error: Error & { code?: string }): void =>
    console.error('Queue error:', error.message || error.code);
auditWorker.on('error', logError);
scheduleWorker.on('error', logError);
auditQueue.on('error', logError);
scheduleQueue.on('error', logError);

await scheduleQueue.upsertJobScheduler(
    'due-projects',
    { every: SCHEDULE_CHECK_INTERVAL },
    { opts: { removeOnComplete: true, removeOnFail: { count: 10 } } },
);

// ─── Graceful Shutdown ───────────────────────────────────────────
let stopping = false;
async function shutdown(): Promise<void> {
    // Running audits are finished first. A second signal stops at once.
    if (stopping) process.exit(1);
    stopping = true;
    console.log('Shutting down worker...');
    await Promise.all([auditWorker.close(), scheduleWorker.close()]);
    await Promise.all([auditQueue.close(), scheduleQueue.close(), proxy.close()]);
    await db.$disconnect();
    process.exit(0);
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

console.log(`Worker ready (concurrency ${CONCURRENCY}, ${RATE_LIMIT_MAX} audits per ${RATE_LIMIT_DURATION} ms)`);
