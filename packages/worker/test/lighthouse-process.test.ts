import { expect, it } from 'vitest';
import { BlockedTargetError } from '@perf-patrol/core';
import { runLighthouseInProcess } from '../src/lighthouse-process';

// Refused before a browser starts, so this runs without Chrome.
it('refuses a private target and reports it as blocked across the process boundary', async () => {
    const options = { proxyPort: 1, timeoutMs: 60_000 };
    await expect(runLighthouseInProcess('http://127.0.0.1:9/', options))
        .rejects.toThrow(BlockedTargetError);
});
