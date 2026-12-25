// Entry point of the process that runs a single audit. See lighthouse-process.ts.
import { BlockedTargetError } from '@perf-patrol/core';
import { runLighthouse } from './lighthouse';
import type { ChildReply, ChildRequest } from './lighthouse-process';

// Do not outlive the worker. Puppeteer stops the browser when this process exits.
process.on('disconnect', () => process.exit(1));

process.once('message', async ({ url, options }: ChildRequest) => {
    let reply: ChildReply;
    try {
        reply = { ok: true, outcome: await runLighthouse(url, options) };
    } catch (error) {
        reply = {
            ok: false,
            message: error instanceof Error ? error.message : String(error),
            blocked: error instanceof BlockedTargetError,
        };
    }
    process.send!(reply, () => process.exit(0));
});
