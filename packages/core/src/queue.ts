import type { JobsOptions } from 'bullmq';
import type { PrismaClient } from '@perf-patrol/database';

export const AUDIT_QUEUE = 'audit-queue';
export const SCHEDULE_QUEUE = 'audit-schedule';

/** The audit row is the source of truth; the worker reads the URL from it. */
export interface AuditJobData {
    auditId: string;
}

/** The part of a BullMQ queue that is needed to request an audit. */
export interface AuditQueue {
    add(name: string, data: AuditJobData, options: JobsOptions): Promise<unknown>;
}

export class QueueUnavailableError extends Error {
    override name = 'QueueUnavailableError';
}

/**
 * Queues an audit row that has just been created. If the queue does not accept
 * the job the row is removed, so nothing is left waiting for ever. A job that
 * arrives late anyway is ignored by the worker because its row is gone.
 */
export async function enqueueAudit(
    db: PrismaClient,
    queue: AuditQueue,
    auditId: string,
): Promise<void> {
    try {
        await queue.add('audit', { auditId }, {
            jobId: auditId,
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: { count: 100 },
            removeOnFail: { count: 50 },
        });
    } catch (cause) {
        await db.auditResult.deleteMany({ where: { id: auditId } });
        throw new QueueUnavailableError('The audit queue is unavailable', { cause });
    }
}
