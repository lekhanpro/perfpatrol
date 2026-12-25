import { existsSync } from 'node:fs';
import path from 'node:path';
import type { NextConfig } from 'next';

const root = path.resolve(process.cwd(), '../..');

// The .env file lives at the repository root; real environment variables win.
const envFile = path.join(root, '.env');
if (existsSync(envFile)) process.loadEnvFile(envFile);

const nextConfig: NextConfig = {
    transpilePackages: ['@perf-patrol/core', '@perf-patrol/database'],
    // The Dockerfile sets this; `next start` does not work with standalone output.
    output: process.env.BUILD_STANDALONE ? 'standalone' : undefined,
    outputFileTracingRoot: root,
    turbopack: { root },
    poweredByHeader: false,
    async headers() {
        return [{
            source: '/:path*',
            headers: [
                { key: 'X-Content-Type-Options', value: 'nosniff' },
                { key: 'X-Frame-Options', value: 'DENY' },
                { key: 'Referrer-Policy', value: 'same-origin' },
            ],
        }];
    },
};

export default nextConfig;
