import { UnrecoverableError } from 'bullmq';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { BlockedTargetError, QueueUnavailableError } from '@perf-patrol/core';
import type { PrismaClient } from '@perf-patrol/database';
import { createTestDatabase } from '@perf-patrol/database/test-db';
import { scoreOf } from '../src/lighthouse';
import { failAudit, processAudit } from '../src/process-audit';
import { queueDueProjects } from '../src/schedule';

let db: PrismaClient;
beforeAll(async () => { db = await createTestDatabase(); });
beforeEach(async () => { await db.project.deleteMany(); });

const createAudit = async () => {
    const project = await db.project.create({
        data: { name: 'Site', url: 'https://example.com/', audits: { create: {} } },
        include: { audits: true },
    });
    return project.audits[0]!.id;
};
const read = (id: string) => db.auditResult.findUniqueOrThrow({ where: { id } });

describe('processAudit', () => {
    it('audits the project URL and stores the score and report', async () => {
        const id = await createAudit();
        const run = vi.fn(async () => {
            expect((await read(id)).status).toBe('PROCESSING');
            return { score: 87, report: { ok: true } };
        });
        expect(await processAudit(db, id, false, run)).toBe(87);
        expect(run).toHaveBeenCalledWith('https://example.com/');
        expect(await read(id)).toMatchObject({
            status: 'COMPLETED', score: 87, reportJson: { ok: true }, errorMsg: null,
        });
    });

    it('stores reports with characters that Postgres refuses', async () => {
        const id = await createAudit();
        await processAudit(db, id, true, async () => ({
            score: 1, report: { nul: 'a\0b', half: 'x\ud83d', literal: '\\u0000' },
        }));
        expect((await read(id)).reportJson).toEqual({
            nul: 'ab', half: 'x�', literal: '\\u0000',
        });
    });

    it('waits for the retry after a failed attempt and clears the error on success', async () => {
        const id = await createAudit();
        const boom = async () => { throw new Error('boom'); };
        await expect(processAudit(db, id, false, boom)).rejects.toThrow('boom');
        expect(await read(id)).toMatchObject({ status: 'PENDING', errorMsg: 'boom' });
        await processAudit(db, id, true, async () => ({ score: 50, report: {} }));
        expect(await read(id)).toMatchObject({ status: 'COMPLETED', errorMsg: null });
    });

    it('fails after the last attempt', async () => {
        const id = await createAudit();
        await expect(processAudit(db, id, true, async () => { throw new Error('boom'); }))
            .rejects.toThrow('boom');
        expect(await read(id)).toMatchObject({ status: 'FAILED', score: null, errorMsg: 'boom' });
    });

    it('does not retry a blocked target', async () => {
        const id = await createAudit();
        await expect(processAudit(db, id, false, async () => {
            throw new BlockedTargetError('not public');
        })).rejects.toThrow(UnrecoverableError);
        expect((await read(id)).status).toBe('FAILED');
    });

    it('skips audits that are finished or deleted', async () => {
        const id = await createAudit();
        const run = vi.fn(async () => ({ score: 1, report: {} }));
        await failAudit(db, id, new Error('gave up'));
        expect(await processAudit(db, id, true, run)).toBeNull();
        expect(await processAudit(db, 'gone', true, run)).toBeNull();
        expect(run).not.toHaveBeenCalled();
    });

    it('copes with a project that is deleted during its audit', async () => {
        const id = await createAudit();
        await expect(processAudit(db, id, true, async () => {
            await db.project.deleteMany();
            return { score: 1, report: {} };
        })).resolves.toBe(1);
    });
});

describe('scoreOf', () => {
    const report = (score: number | null) => ({ categories: { performance: { score } } });

    it('converts to a percentage', () => {
        expect(scoreOf(report(0.875))).toBe(88);
        expect(scoreOf(report(0))).toBe(0);
    });

    it('does not report an audit without a result as a score of 0', () => {
        expect(() => scoreOf(report(null))).toThrow('could not compute');
        expect(() => scoreOf({
            ...report(null), runtimeError: { code: 'NO_FCP', message: 'nothing painted' },
        })).toThrow('NO_FCP');
    });
});

describe('queueDueProjects', () => {
    const now = new Date('2026-03-10T12:00:00Z');
    const daysAgo = (days: number) => new Date(now.getTime() - days * 86_400_000);
    const project = (name: string, frequency: string, ...ages: number[]) =>
        db.project.create({
            data: {
                name, url: 'https://example.com/', frequency,
                audits: { create: ages.map((age) => ({ createdAt: daysAgo(age) })) },
            },
        });

    it('queues only projects whose newest audit is older than their frequency', async () => {
        const due = [
            await project('daily due', 'daily', 5, 1),
            await project('weekly due', 'weekly', 8),
            await project('never audited', 'daily'),
        ].map((p) => p.id).sort();
        await project('daily recent', 'daily', 5, 0.5);
        await project('weekly recent', 'weekly', 3);

        const add = vi.fn(async (_name: string, _data: { auditId: string }) => undefined);
        expect(await queueDueProjects(db, { add }, now)).toBe(3);
        const audits = await db.auditResult.findMany({
            where: { id: { in: add.mock.calls.map(([, data]) => data.auditId) } },
        });
        expect(audits.map((a) => a.projectId).sort()).toEqual(due);
        expect(await queueDueProjects(db, { add }, now)).toBe(0);
    });

    it('leaves no audit behind when the queue is down', async () => {
        await project('due', 'daily');
        const add = async () => { throw new Error('down'); };
        await expect(queueDueProjects(db, { add }, now)).rejects.toThrow(QueueUnavailableError);
        expect(await db.auditResult.count()).toBe(0);
    });
});
