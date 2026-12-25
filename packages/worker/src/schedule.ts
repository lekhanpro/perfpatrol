import { enqueueAudit, type AuditQueue } from '@perf-patrol/core';
import type { PrismaClient } from '@perf-patrol/database';

const HOUR = 3_600_000;
export const INTERVALS: Record<string, number> = { daily: 24 * HOUR, weekly: 7 * 24 * HOUR };

/** Queues an audit for each project whose newest audit is older than its frequency. */
export async function queueDueProjects(
    db: PrismaClient,
    queue: AuditQueue,
    now: Date,
): Promise<number> {
    let queued = 0;
    for (const [frequency, interval] of Object.entries(INTERVALS)) {
        const due = await db.project.findMany({
            where: {
                frequency,
                audits: { none: { createdAt: { gt: new Date(now.getTime() - interval) } } },
            },
            select: { id: true },
        });
        for (const project of due) {
            const audit = await db.auditResult.create({
                data: { projectId: project.id, createdAt: now },
            });
            await enqueueAudit(db, queue, audit.id);
            queued++;
        }
    }
    return queued;
}
