import {
    BlockedTargetError, QueueUnavailableError, enqueueAudit, parseAuditUrl, portOf, resolveTarget,
    type AuditQueue, type GuardOptions,
} from '@perf-patrol/core';
import type { PrismaClient } from '@perf-patrol/database';

export interface ScanDeps {
    db: PrismaClient;
    queue: AuditQueue;
    guard?: GuardOptions;
}

export interface ApiResult {
    status: number;
    body: Record<string, unknown>;
}

const MAX_NAME_LENGTH = 200;
const FREQUENCIES = ['daily', 'weekly'];

const fail = (status: number, error: string): ApiResult => ({ status, body: { error } });

/** Handles the body of POST /api/scan. */
export async function requestScan(body: unknown, { db, queue, guard }: ScanDeps): Promise<ApiResult> {
    if (typeof body !== 'object' || body === null) return fail(400, 'Body must be a JSON object');
    const { url, projectId, name, frequency = 'daily' } = body as Record<string, unknown>;

    if (typeof projectId !== 'string' || !projectId) return fail(400, 'Missing projectId');
    if (url !== undefined && typeof url !== 'string') return fail(400, 'Invalid URL');

    const isNew = projectId === 'new';
    let target = url;
    if (isNew) {
        if (!url) return fail(400, 'Missing url');
        if (typeof frequency !== 'string' || !FREQUENCIES.includes(frequency)) {
            return fail(400, 'frequency must be "daily" or "weekly"');
        }
        if (name != null && (typeof name !== 'string' || name.length > MAX_NAME_LENGTH)) {
            return fail(400, `name must be text of at most ${MAX_NAME_LENGTH} characters`);
        }
    } else {
        const project = await db.project.findUnique({ where: { id: projectId } });
        if (!project) return fail(404, 'Project not found');
        // A different URL would mix another site's scores into this project's history.
        if (url && !sameUrl(url, project.url)) {
            return fail(400, 'url does not match the project; use projectId "new" for another URL');
        }
        target = project.url;
    }

    let parsed: URL;
    try {
        parsed = parseAuditUrl(target!);
        await resolveTarget(parsed.hostname, portOf(parsed), guard);
    } catch (error) {
        return fail(400, error instanceof BlockedTargetError
            ? error.message
            : 'The host name in the URL could not be resolved');
    }

    const audit = await db.auditResult.create({
        data: {
            project: isNew
                ? {
                    create: {
                        name: (typeof name === 'string' && name.trim()) || parsed.hostname,
                        url: parsed.href,
                        frequency: frequency as string,
                    },
                }
                : { connect: { id: projectId } },
        },
    });

    try {
        await enqueueAudit(db, queue, audit.id);
    } catch (error) {
        if (!(error instanceof QueueUnavailableError)) throw error;
        console.error('[scan]', error.message, error.cause);
        // Undo the project as well, so that trying again does not create a second one.
        if (isNew) await db.project.deleteMany({ where: { id: audit.projectId } });
        return fail(503, 'The audit queue is unavailable. Try again later.');
    }

    return {
        status: 200,
        body: {
            success: true,
            message: 'Scan queued',
            auditId: audit.id,
            projectId: audit.projectId,
        },
    };
}

function sameUrl(a: string, b: string): boolean {
    return URL.canParse(a) && URL.canParse(b) && new URL(a).href === new URL(b).href;
}
