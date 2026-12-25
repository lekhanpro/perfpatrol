import { createHash, timingSafeEqual } from 'node:crypto';

type Env = Record<string, string | undefined>;
export type Access = 'granted' | 'denied' | 'unconfigured';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * One shared password protects the whole app, sent as HTTP Basic credentials
 * with any username. Without a configured password a production server stays
 * closed; only `next dev` is open.
 */
export function checkAccess(authorization: string | null, env: Env = process.env): Access {
    const password = env.PERFPATROL_PASSWORD;
    if (!password) return env.NODE_ENV === 'development' ? 'granted' : 'unconfigured';

    const encoded = /^Basic ([A-Za-z0-9+/=]+)$/i.exec(authorization ?? '')?.[1];
    if (!encoded) return 'denied';
    const credentials = Buffer.from(encoded, 'base64').toString('utf8');
    const separator = credentials.indexOf(':');
    if (separator === -1) return 'denied';
    return timingSafeEqual(digest(credentials.slice(separator + 1)), digest(password))
        ? 'granted'
        : 'denied';
}

/** The response for a request without access, or null if it may continue. */
export function denyAccess(authorization: string | null, env?: Env): Response | null {
    switch (checkAccess(authorization, env)) {
        case 'granted':
            return null;
        case 'unconfigured':
            return Response.json(
                { error: 'PERFPATROL_PASSWORD is not set on the server' },
                { status: 503 },
            );
        case 'denied':
            return Response.json(
                { error: 'Authentication required' },
                {
                    status: 401,
                    headers: { 'WWW-Authenticate': 'Basic realm="Perf-Patrol", charset="UTF-8"' },
                },
            );
    }
}
