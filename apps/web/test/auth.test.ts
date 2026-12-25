import { describe, expect, it } from 'vitest';
import { NextRequest } from 'next/server';
import { unstable_doesMiddlewareMatch as doesProxyMatch } from 'next/experimental/testing/server';
import { checkAccess, denyAccess } from '../lib/auth';
import { config } from '../proxy';

const env = { NODE_ENV: 'production', PERFPATROL_PASSWORD: 'correct: horse é' };
const basic = (credentials: string) => `Basic ${Buffer.from(credentials).toString('base64')}`;

describe('checkAccess', () => {
    it('accepts the password with any username', () => {
        expect(checkAccess(basic('admin:correct: horse é'), env)).toBe('granted');
        expect(checkAccess(basic(':correct: horse é'), env)).toBe('granted');
    });

    it.each([
        null, '', 'Basic', 'Basic !!!', basic('correct: horse é'), basic('admin:'),
        basic('admin:wrong'), basic('nocolon'), 'Bearer correct: horse é',
    ])('refuses %j', (header) => expect(checkAccess(header, env)).toBe('denied'));

    it('stays closed when no password is configured, except in development', () => {
        expect(checkAccess(null, { NODE_ENV: 'production' })).toBe('unconfigured');
        expect(checkAccess(basic('a:'), { NODE_ENV: 'production', PERFPATROL_PASSWORD: '' }))
            .toBe('unconfigured');
        expect(checkAccess(null, {})).toBe('unconfigured');
        expect(checkAccess(null, { NODE_ENV: 'development' })).toBe('granted');
    });

    it('asks the browser for credentials', () => {
        const response = denyAccess(null, env)!;
        expect(response.status).toBe(401);
        expect(response.headers.get('www-authenticate')).toContain('Basic');
        expect(denyAccess(null, { NODE_ENV: 'production' })!.status).toBe(503);
        expect(denyAccess(basic('a:correct: horse é'), env)).toBeNull();
    });
});

describe('proxy matcher', () => {
    it.each([
        ['/', true], ['/dashboard', true], ['/dashboard/projects', true], ['/api/scan', true],
        ['/api/projects/1', true], ['/_next/static/chunks/a.js', false],
    ])('%s -> %s', (url, expected) => {
        expect(doesProxyMatch({ config, nextConfig: {}, url: new NextRequest(new URL(url, 'http://x')).nextUrl.pathname }))
            .toBe(expected);
    });
});
