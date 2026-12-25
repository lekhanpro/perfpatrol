import 'server-only';
import { headers } from 'next/headers';
import { checkAccess } from './auth';

/** Second check next to the data, in case a request ever gets past proxy.ts. */
export async function requireAccess(): Promise<void> {
    const authorization = (await headers()).get('authorization');
    if (checkAccess(authorization) !== 'granted') throw new Error('Unauthorized');
}
