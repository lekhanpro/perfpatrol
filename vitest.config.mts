import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const web = fileURLToPath(new URL('./apps/web/', import.meta.url));

export default defineConfig({
    resolve: {
        alias: [
            { find: /^@\//, replacement: web },
            { find: 'server-only', replacement: `${web}test/server-only.ts` },
        ],
    },
    test: {
        include: ['{apps,packages}/*/test/**/*.test.ts'],
        testTimeout: 30_000,
        hookTimeout: 60_000,
    },
});
