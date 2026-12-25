import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PrismaClient } from '@perf-patrol/database';
import { createTestDatabase } from '@perf-patrol/database/test-db';
import { getOverview, getProjects } from '../lib/dashboard-data';

let db: PrismaClient;
const add = vi.hoisted(() => vi.fn());
vi.mock('@perf-patrol/database', async (original) => ({
    ...(await original<typeof import('@perf-patrol/database')>()),
    getPrisma: () => db,
}));
vi.mock('../lib/queue', () => ({ auditQueue: { add } }));

const { POST } = await import('../app/api/scan/route');
const { DELETE } = await import('../app/api/projects/[id]/route');

const authorization = `Basic ${Buffer.from('me:secret').toString('base64')}`;
const headers = { authorization, 'content-type': 'application/json' };
// A public IP address, so that no test needs DNS. Nothing connects to it.
const URL_A = 'https://1.1.1.1/';

const post = async (body: unknown, extra: Record<string, string> = headers) => {
    const response = await POST(new Request('http://localhost/api/scan', {
        method: 'POST', headers: extra, body: typeof body === 'string' ? body : JSON.stringify(body),
    }));
    return { status: response.status, body: await response.json() };
};
const del = (id: string, extra: Record<string, string> = { authorization }) =>
    DELETE(new Request(`http://localhost/api/projects/${id}`, { method: 'DELETE', headers: extra }), {
        params: Promise.resolve({ id }),
    });

beforeAll(async () => {
    vi.stubEnv('PERFPATROL_PASSWORD', 'secret');
    db = await createTestDatabase();
});
beforeEach(async () => {
    await db.project.deleteMany();
    add.mockReset();
});

describe('access', () => {
    it('refuses requests without the password and changes nothing', async () => {
        const project = await db.project.create({ data: { name: 'A', url: URL_A } });
        expect((await post({ projectId: 'new', url: URL_A }, { 'content-type': 'application/json' })).status).toBe(401);
        expect((await del(project.id, {})).status).toBe(401);
        expect(await db.project.count()).toBe(1);
        expect(add).not.toHaveBeenCalled();
    });

    it('refuses body types that another site could send without a preflight', async () => {
        const { status } = await post({ projectId: 'new', url: URL_A }, { authorization, 'content-type': 'text/plain' });
        expect(status).toBe(415);
    });
});

describe('POST /api/scan', () => {
    it('creates a project and queues its first audit', async () => {
        const { status, body } = await post({ projectId: 'new', url: 'https://1.1.1.1', frequency: 'weekly' });
        expect(status).toBe(200);
        expect(body).toMatchObject({ success: true });
        const audit = await db.auditResult.findUniqueOrThrow({
            where: { id: body.auditId }, include: { project: true },
        });
        expect(audit).toMatchObject({
            status: 'PENDING', projectId: body.projectId,
            project: { name: '1.1.1.1', url: URL_A, frequency: 'weekly' },
        });
        expect(add).toHaveBeenCalledWith('audit', { auditId: audit.id }, expect.objectContaining({ jobId: audit.id }));
    });

    it('scans an existing project again, only at its own URL', async () => {
        const { id } = await db.project.create({ data: { name: 'A', url: URL_A } });
        expect((await post({ projectId: id })).status).toBe(200);
        expect((await post({ projectId: id, url: 'https://1.1.1.1' })).status).toBe(200);
        expect((await post({ projectId: id, url: 'https://1.0.0.1/' })).status).toBe(400);
        expect(await db.auditResult.count({ where: { projectId: id } })).toBe(2);
    });

    it.each([
        ['malformed JSON', '{', 400],
        ['a body that is not an object', 'null', 400],
        ['no project', { url: URL_A }, 400],
        ['an unknown project', { projectId: 'nope', url: URL_A }, 404],
        ['a project ID of another type', { projectId: { not: '' }, url: URL_A }, 400],
        ['no URL', { projectId: 'new' }, 400],
        ['a private address', { projectId: 'new', url: 'http://169.254.169.254/latest' }, 400],
        ['a loopback name', { projectId: 'new', url: 'http://localhost:6379' }, 400],
        ['another protocol', { projectId: 'new', url: 'file:///etc/passwd' }, 400],
        ['an unknown frequency', { projectId: 'new', url: URL_A, frequency: 'hourly' }, 400],
        ['a name of another type', { projectId: 'new', url: URL_A, name: {} }, 400],
    ])('refuses %s', async (_label, body, expected) => {
        const result = await post(body);
        expect(result.status).toBe(expected);
        expect(result.body.error).toEqual(expect.any(String));
        expect(await db.project.count()).toBe(0);
        expect(add).not.toHaveBeenCalled();
    });

    it('leaves nothing behind when the queue is down', async () => {
        vi.spyOn(console, 'error').mockImplementationOnce(() => {});
        add.mockRejectedValue(new Error('down'));
        expect((await post({ projectId: 'new', url: URL_A })).status).toBe(503);
        expect(await db.project.count()).toBe(0);
    });
});

describe('DELETE /api/projects/:id', () => {
    it('deletes one project with its audits', async () => {
        const make = () => db.project.create({ data: { name: 'A', url: URL_A, audits: { create: {} } } });
        const [first, second] = [await make(), await make()];
        expect((await del(first.id)).status).toBe(204);
        expect((await del(first.id)).status).toBe(404);
        expect((await db.auditResult.findMany()).map((a) => a.projectId)).toEqual([second.id]);
    });
});

describe('dashboard data', () => {
    const day = (n: number) => new Date(Date.UTC(2026, 0, n));

    it('summarises only what was measured, newest audits in time order', async () => {
        expect(await getOverview(db)).toMatchObject({ averageScore: null, totalScans: 0, chart: [] });
        await db.project.create({
            data: {
                name: 'A', url: URL_A,
                audits: {
                    create: [
                        ...Array.from({ length: 25 }, (_, i) => ({
                            status: 'COMPLETED' as const, score: i < 5 ? 40 : 90, createdAt: day(i + 1),
                        })),
                        { status: 'FAILED', createdAt: day(26) },
                        { createdAt: day(27) },
                    ],
                },
            },
        });
        const overview = await getOverview(db);
        expect(overview).toMatchObject({
            totalScans: 27, criticalAudits: 5, failedAudits: 1, averageScore: 80,
        });
        expect(overview.chart).toHaveLength(20);
        expect(overview.chart[0]!.createdAt).toEqual(day(6));
        expect(overview.chart.at(-1)!.createdAt).toEqual(day(25));
        expect(overview.recentScans[0]!.status).toBe('PENDING');
        expect(overview.recentScans[0]).not.toHaveProperty('reportJson');
    });

    it('keeps showing the last score while a new audit runs', async () => {
        await db.project.create({
            data: {
                name: 'A', url: URL_A,
                audits: {
                    create: [
                        { status: 'COMPLETED', score: 0, createdAt: day(1) },
                        { status: 'COMPLETED', score: 70, createdAt: day(2) },
                        { createdAt: day(3) },
                    ],
                },
            },
        });
        const [project] = await getProjects(db);
        expect(project).toMatchObject({ latestScore: 70, scanCount: 3, latestAudit: { status: 'PENDING' } });
        expect(project!.history.map((h) => h.score)).toEqual([0, 70]);
    });
});
