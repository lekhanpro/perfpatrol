import { BlockedTargetError } from '@perf-patrol/core';
import { JobStatus, type Prisma, type PrismaClient } from '@perf-patrol/database';
import { UnrecoverableError } from 'bullmq';
import type { AuditOutcome } from './lighthouse';

const UNFINISHED = [JobStatus.PENDING, JobStatus.PROCESSING];
const MAX_ERROR_LENGTH = 1000;

// Reports quote text from the audited page. Postgres rejects NUL characters and
// lone surrogates in JSON, so one odd page could never be saved.
const cleanText = (text: string): string => text.replaceAll('\0', '').toWellFormed();

function cleanJson(value: unknown): Prisma.InputJsonValue {
    return JSON.parse(JSON.stringify(value), (_key, v) =>
        typeof v === 'string' ? cleanText(v) : v,
    );
}

export function errorText(error: unknown): string {
    const message = error instanceof Error ? error.message : String(error);
    return cleanText(message).slice(0, MAX_ERROR_LENGTH);
}

/** Marks an unfinished audit as failed. Finished audits are left alone. */
export async function failAudit(db: PrismaClient, auditId: string, error: unknown): Promise<void> {
    await db.auditResult.updateMany({
        where: { id: auditId, status: { in: UNFINISHED } },
        data: { status: JobStatus.FAILED, errorMsg: errorText(error) },
    });
}

/**
 * Runs one audit and stores the outcome. Returns null if there is nothing to do
 * because the audit was deleted or is already finished.
 */
export async function processAudit(
    db: PrismaClient,
    auditId: string,
    isLastAttempt: boolean,
    run: (url: string) => Promise<AuditOutcome>,
): Promise<number | null> {
    // PROCESSING is included: a job is redelivered when a worker dies half way.
    const claimed = await db.auditResult.updateMany({
        where: { id: auditId, status: { in: UNFINISHED } },
        data: { status: JobStatus.PROCESSING },
    });
    if (claimed.count === 0) return null;
    const audit = await db.auditResult.findUnique({
        where: { id: auditId },
        select: { project: { select: { url: true } } },
    });
    if (!audit) return null;

    try {
        const { score, report } = await run(audit.project.url);
        await db.auditResult.updateMany({
            where: { id: auditId },
            data: {
                status: JobStatus.COMPLETED,
                score,
                reportJson: cleanJson(report),
                errorMsg: null,
            },
        });
        return score;
    } catch (error) {
        const blocked = error instanceof BlockedTargetError;
        if (blocked || isLastAttempt) {
            await failAudit(db, auditId, error);
        } else {
            await db.auditResult.updateMany({
                where: { id: auditId, status: JobStatus.PROCESSING },
                data: { status: JobStatus.PENDING, errorMsg: errorText(error) },
            });
        }
        throw blocked ? new UnrecoverableError(errorText(error)) : error;
    }
}
