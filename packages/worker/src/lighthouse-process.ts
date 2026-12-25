import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { BlockedTargetError } from '@perf-patrol/core';
import type { AuditOutcome, RunOptions } from './lighthouse';

export interface ChildRequest {
    url: string;
    options: RunOptions;
}

export type ChildReply =
    | { ok: true; outcome: AuditOutcome }
    | { ok: false; message: string; blocked: boolean };

const CHILD = fileURLToPath(new URL('./lighthouse-child.ts', import.meta.url));
const KILL_GRACE = 30_000;

/**
 * Runs an audit in its own process. Lighthouse keeps its timing marks in global
 * state, so two audits in one process break each other.
 */
export function runLighthouseInProcess(url: string, options: RunOptions): Promise<AuditOutcome> {
    return new Promise((resolve, reject) => {
        // The browser opens untrusted pages, so it does not get the credentials.
        const { DATABASE_URL: _db, REDIS_URL: _redis, ...env } = process.env;
        const child = fork(CHILD, { execArgv: ['--import', 'tsx'], env });
        // The child enforces the timeout itself; this is for one that hangs.
        const timer = setTimeout(() => child.kill('SIGKILL'), options.timeoutMs + KILL_GRACE);

        child.once('message', (reply: ChildReply) => {
            if (reply.ok) resolve(reply.outcome);
            else reject(new (reply.blocked ? BlockedTargetError : Error)(reply.message));
        });
        child.once('error', reject);
        child.once('exit', (code, signal) => {
            clearTimeout(timer);
            // Has no effect if a reply arrived first.
            reject(new Error(`The audit process stopped (${signal ?? `code ${code}`})`));
        });
        child.send({ url, options } satisfies ChildRequest);
    });
}
