import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

it('uses the image that contains the Chrome build for the installed Puppeteer', () => {
    const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
    const { dependencies } = JSON.parse(read('../package.json'));
    expect(read('../Dockerfile')).toContain(
        `FROM ghcr.io/puppeteer/puppeteer:${dependencies.puppeteer}\n`,
    );
});
