import { parseAllowedHosts } from '@perf-patrol/core';
import { getPrisma } from '@perf-patrol/database';
import { denyAccess } from '@/lib/auth';
import { auditQueue } from '@/lib/queue';
import { requestScan } from '@/lib/scan';

export async function POST(request: Request): Promise<Response> {
    const denied = denyAccess(request.headers.get('authorization'));
    if (denied) return denied;

    // Browsers only send this type across origins after a preflight, which this app
    // never answers. That stops other sites from using the visitor's credentials.
    if (!/^application\/json\s*(;|$)/i.test(request.headers.get('content-type') ?? '')) {
        return Response.json({ error: 'Content-Type must be application/json' }, { status: 415 });
    }

    let body: unknown;
    try {
        body = await request.json();
    } catch {
        return Response.json({ error: 'Body is not valid JSON' }, { status: 400 });
    }

    try {
        const result = await requestScan(body, {
            db: getPrisma(),
            queue: auditQueue,
            guard: {
                allowedPrivateHosts: parseAllowedHosts(process.env.AUDIT_ALLOWED_PRIVATE_HOSTS),
            },
        });
        return Response.json(result.body, { status: result.status });
    } catch (error) {
        console.error('[API] /api/scan error:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
