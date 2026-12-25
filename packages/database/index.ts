import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/client';

export * from './generated/client';

const globalForPrisma = globalThis as unknown as {
    prisma: PrismaClient | undefined;
};

function createClient(): PrismaClient {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is not set');
    // node-postgres ignores Prisma's `?schema=` parameter, so pass it on.
    const schema = new URL(connectionString).searchParams.get('schema') ?? undefined;
    return new PrismaClient({ adapter: new PrismaPg({ connectionString }, { schema }) });
}

/** One Prisma client per process, created on first use so builds need no database. */
export function getPrisma(): PrismaClient {
    return (globalForPrisma.prisma ??= createClient());
}
