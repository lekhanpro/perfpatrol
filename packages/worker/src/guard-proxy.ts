import http from 'node:http';
import net, { type AddressInfo, type LookupFunction } from 'node:net';
import type { Duplex } from 'node:stream';
import {
    BlockedTargetError, portOf, resolveTarget, type GuardOptions, type ResolvedAddress,
} from '@perf-patrol/core';

export interface GuardProxy {
    port: number;
    close(): Promise<void>;
}

/** Makes a socket connect to addresses that were already checked. */
function pinnedLookup(addresses: ResolvedAddress[]): LookupFunction {
    return ((_hostname, options, callback) => {
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0]!.address, addresses[0]!.family);
    }) as LookupFunction;
}

/**
 * A forward proxy for the audit browser. Every connection that a page causes
 * (redirects, frames, scripts, fetches) goes through it, and it only connects to
 * public addresses. It resolves names itself and connects to the address that it
 * checked, so DNS rebinding does not get around it.
 */
export async function startGuardProxy(options: GuardOptions = {}): Promise<GuardProxy> {
    const sockets = new Set<Duplex>();
    const track = (socket: Duplex): void => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        socket.on('error', () => socket.destroy());
    };

    const server = http.createServer(async (req, res) => {
        const refuse = (error: unknown): void => {
            if (res.headersSent) return void res.destroy();
            const blocked = error instanceof BlockedTargetError;
            res.writeHead(blocked ? 403 : 502, { 'content-type': 'text/plain' });
            res.end(blocked ? 'Blocked by Perf-Patrol' : 'Upstream unavailable');
        };
        try {
            const url = new URL(req.url ?? '');
            if (url.protocol !== 'http:') throw new BlockedTargetError('Unsupported protocol');
            const addresses = await resolveTarget(url.hostname, portOf(url), options);
            const headers = { ...req.headers };
            delete headers['proxy-connection'];
            const upstream = http.request(url, {
                method: req.method,
                headers,
                agent: false,
                lookup: pinnedLookup(addresses),
            });
            upstream.on('response', (response) => {
                res.writeHead(response.statusCode ?? 502, response.rawHeaders);
                response.on('error', () => res.destroy());
                response.pipe(res);
            });
            upstream.on('error', refuse);
            res.on('close', () => upstream.destroy());
            req.pipe(upstream);
        } catch (error) {
            refuse(error);
        }
    });

    server.on('connect', async (req: http.IncomingMessage, client: Duplex, head: Buffer) => {
        track(client);
        try {
            const target = new URL(`http://${req.url}`);
            const port = portOf(target);
            const addresses = await resolveTarget(target.hostname, port, options);
            if (client.destroyed) return;
            const upstream = net.connect({
                host: target.hostname.replace(/^\[(.*)\]$/, '$1'),
                port,
                lookup: pinnedLookup(addresses),
            });
            track(upstream);
            upstream.once('connect', () => {
                client.write('HTTP/1.1 200 Connection Established\r\n\r\n');
                if (head.length) upstream.write(head);
                upstream.pipe(client).pipe(upstream);
            });
            upstream.once('close', () => client.destroy());
            client.once('close', () => upstream.destroy());
        } catch (error) {
            const status = error instanceof BlockedTargetError ? '403 Forbidden' : '502 Bad Gateway';
            client.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
        }
    });
    server.on('connection', track);

    await new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });

    return {
        port: (server.address() as AddressInfo).port,
        close: () =>
            new Promise((resolve) => {
                server.close(() => resolve());
                for (const socket of sockets) socket.destroy();
            }),
    };
}
