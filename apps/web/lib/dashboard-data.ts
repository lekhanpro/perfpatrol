import type { PrismaClient } from '@perf-patrol/database';

const CHART_POINTS = 20;
const PROJECT_HISTORY = 10;

export async function getOverview(db: PrismaClient) {
    const [totalScans, criticalAudits, failedAudits, average, latest, recentScans] =
        await Promise.all([
            db.auditResult.count(),
            db.auditResult.count({ where: { status: 'COMPLETED', score: { lt: 50 } } }),
            db.auditResult.count({ where: { status: 'FAILED' } }),
            db.auditResult.aggregate({ where: { status: 'COMPLETED' }, _avg: { score: true } }),
            db.auditResult.findMany({
                where: { status: 'COMPLETED', score: { not: null } },
                select: { score: true, createdAt: true },
                orderBy: { createdAt: 'desc' },
                take: CHART_POINTS,
            }),
            // Reports are large, so select only what the page shows.
            db.auditResult.findMany({
                select: {
                    id: true, status: true, score: true, errorMsg: true, createdAt: true,
                    project: { select: { name: true, url: true } },
                },
                orderBy: { createdAt: 'desc' },
                take: 5,
            }),
        ]);

    return {
        totalScans,
        criticalAudits,
        failedAudits,
        averageScore: average._avg.score === null ? null : Math.round(average._avg.score),
        chart: latest.reverse(),
        recentScans,
    };
}

export async function getProjects(db: PrismaClient) {
    const audit = { id: true, score: true, status: true, createdAt: true } as const;
    const projects = await db.project.findMany({
        include: {
            audits: { orderBy: { createdAt: 'desc' }, take: PROJECT_HISTORY, select: audit },
            _count: { select: { audits: true } },
        },
        orderBy: { createdAt: 'desc' },
    });

    return projects.map(({ audits, _count, ...project }) => {
        const scored = audits.filter((a) => a.score !== null);
        return {
            ...project,
            scanCount: _count.audits,
            latestAudit: audits[0] ?? null,
            // The newest audit may still be running or have failed.
            latestScore: scored[0]?.score ?? null,
            history: scored.map((a) => ({ id: a.id, score: a.score! })).reverse(),
        };
    });
}
