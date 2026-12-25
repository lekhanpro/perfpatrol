import { readdirSync, readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PrismaPGlite } from 'pglite-prisma-adapter';
import { PrismaClient } from './generated/client';

/** An in-process Postgres with the committed migrations applied. For tests only. */
export async function createTestDatabase(): Promise<PrismaClient> {
    const pg = new PGlite();
    const migrations = new URL('./prisma/migrations/', import.meta.url);
    for (const entry of readdirSync(migrations, { withFileTypes: true })
        .filter((e) => e.isDirectory())
        .map((e) => e.name)
        .sort()) {
        await pg.exec(readFileSync(new URL(`${entry}/migration.sql`, migrations), 'utf8'));
    }
    return new PrismaClient({ adapter: new PrismaPGlite(pg) });
}
