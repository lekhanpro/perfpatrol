import { NextResponse, type NextRequest } from 'next/server';
import { denyAccess } from '@/lib/auth';

export function proxy(request: NextRequest): Response {
    return denyAccess(request.headers.get('authorization')) ?? NextResponse.next();
}

export const config = {
    matcher: ['/((?!_next/static|_next/image).*)'],
};
