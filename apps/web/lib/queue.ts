import 'server-only';
import { Queue } from 'bullmq';
import { AUDIT_QUEUE, type AuditJobData, type AuditQueue } from '@perf-patrol/core';

const TIMEOUT = 5000;

const globalForQueue = globalThis as unknown as { auditQueue: Queue<AuditJobData> | undefined };

function getQueue(): Queue<AuditJobData> {
    if (!globalForQueue.auditQueue) {
        const queue = new Queue<AuditJobData>(AUDIT_QUEUE, {
            connection: { url: process.env.REDIS_URL || 'redis://localhost:6379' },
        });
        queue.on('error', (error: Error & { code?: string }) =>
            console.error('[queue]', error.message || error.code));
        globalForQueue.auditQueue = queue;
    }
    return globalForQueue.auditQueue;
}

/** Commands wait for a connection for ever while Redis is down, so limit them. */
async function withTimeout<T>(work: Promise<T>): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    try {
        return await Promise.race([
            work,
            new Promise<never>((_resolve, reject) => {
                timer = setTimeout(() => reject(new Error('Redis did not answer')), TIMEOUT);
            }),
        ]);
    } finally {
        clearTimeout(timer);
    }
}

export const auditQueue: AuditQueue = {
    add: (name, data, options) => withTimeout(getQueue().add(name, data, options)),
};

export type WorkerStatus = 'online' | 'offline' | 'unknown';

export async function getWorkerStatus(): Promise<WorkerStatus> {
    try {
        return (await withTimeout(getQueue().getWorkersCount())) > 0 ? 'online' : 'offline';
    } catch {
        return 'unknown';
    }
}
