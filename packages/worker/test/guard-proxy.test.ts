import http from 'node:http';
import net, { type AddressInfo } from 'node:net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { LookupFn } from '@perf-patrol/core';
import { startGuardProxy, type GuardProxy } from '../src/guard-proxy';

let site: http.Server;
let sitePort: number;
let hits: string[] = [];
let proxy: GuardProxy;
const lookups: string[] = [];

// Every name leads to this machine; only "allowed.test" is listed as permitted.
const lookup: LookupFn = async (host) => {
    lookups.push(host);
    return [{ address: '127.0.0.1', family: 4 }];
};

beforeAll(async () => {
    site = http.createServer((req, res) => {
        hits.push(`${req.headers.host}${req.url}`);
        if (req.url === '/redirect') {
            res.writeHead(302, { location: `http://127.0.0.1:${sitePort}/secret` }).end();
        } else {
            res.end('hello');
        }
    });
    await new Promise<void>((resolve) => site.listen(0, '127.0.0.1', resolve));
    sitePort = (site.address() as AddressInfo).port;
    proxy = await startGuardProxy({ allowedPrivateHosts: ['allowed.test'], lookup });
});
afterAll(async () => {
    await proxy.close();
    site.close();
});
beforeEach(() => {
    hits = [];
    lookups.length = 0;
});

function get(url: string): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
        http.get({
            host: '127.0.0.1', port: proxy.port, path: url, headers: { host: new URL(url).host },
        }, (res) => {
            let body = '';
            res.on('data', (chunk) => (body += chunk));
            res.on('end', () => resolve({ status: res.statusCode!, body }));
        }).on('error', reject);
    });
}

function tunnel(target: string): Promise<string> {
    return new Promise((resolve, reject) => {
        const socket = net.connect(proxy.port, '127.0.0.1', () => {
            socket.write(`CONNECT ${target} HTTP/1.1\r\nHost: ${target}\r\n\r\n`);
        });
        let reply = '';
        socket.on('data', (chunk) => {
            reply += chunk;
            if (reply.endsWith('Established\r\n\r\n')) {
                socket.write(`GET /tunnel HTTP/1.1\r\nHost: ${target}\r\nConnection: close\r\n\r\n`);
            }
        });
        socket.on('close', () => resolve(reply));
        socket.on('error', reject);
    });
}

describe('guard proxy', () => {
    it('forwards plain HTTP and resolves the name once', async () => {
        expect(await get(`http://allowed.test:${sitePort}/page`)).toEqual({ status: 200, body: 'hello' });
        expect(hits).toEqual([`allowed.test:${sitePort}/page`]);
        expect(lookups).toEqual(['allowed.test']);
    });

    it('tunnels CONNECT requests', async () => {
        const reply = await tunnel(`allowed.test:${sitePort}`);
        expect(reply).toContain('200 Connection Established');
        expect(reply).toContain('hello');
        expect(lookups).toEqual(['allowed.test']);
    });

    it('refuses names that resolve to a private address', async () => {
        expect((await get(`http://rebind.test:${sitePort}/`)).status).toBe(403);
        expect(await tunnel(`rebind.test:${sitePort}`)).toMatch(/^HTTP\/1\.1 403 /);
        expect(hits).toEqual([]);
    });

    it('refuses literal private addresses', async () => {
        expect((await get(`http://127.0.0.1:${sitePort}/`)).status).toBe(403);
        expect(await tunnel(`127.0.0.1:${sitePort}`)).toMatch(/^HTTP\/1\.1 403 /);
        expect(await tunnel(`[::1]:${sitePort}`)).toMatch(/^HTTP\/1\.1 403 /);
        expect(hits).toEqual([]);
    });

    it('passes a redirect on without following it, and refuses its target', async () => {
        expect((await get(`http://allowed.test:${sitePort}/redirect`)).status).toBe(302);
        expect((await get(`http://127.0.0.1:${sitePort}/secret`)).status).toBe(403);
        expect(hits).toEqual([`allowed.test:${sitePort}/redirect`]);
    });

    it('survives malformed CONNECT targets', async () => {
        expect(await tunnel('%%%')).toMatch(/^HTTP\/1\.1 (400|502) /);
        expect((await get(`http://allowed.test:${sitePort}/again`)).status).toBe(200);
    });
});
