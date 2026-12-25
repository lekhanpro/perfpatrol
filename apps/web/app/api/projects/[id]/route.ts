import { getPrisma } from '@perf-patrol/database';
import { denyAccess } from '@/lib/auth';

export async function DELETE(
    request: Request,
    { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
    const denied = denyAccess(request.headers.get('authorization'));
    if (denied) return denied;

    try {
        // The audits go with it. The worker skips queued jobs whose audit is gone.
        const { count } = await getPrisma().project.deleteMany({ where: { id: (await params).id } });
        return count > 0
            ? new Response(null, { status: 204 })
            : Response.json({ error: 'Project not found' }, { status: 404 });
    } catch (error) {
        console.error('[API] /api/projects error:', error);
        return Response.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
