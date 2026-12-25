import { lookup as dnsLookup } from 'node:dns/promises';
import { BlockList, isIP } from 'node:net';

/**
 * Users choose the URLs that the worker's browser opens, so every target has to
 * be checked: without this an audit could reach the database, a cloud metadata
 * service or anything else on the worker's network.
 */

export interface ResolvedAddress {
    address: string;
    family: 4 | 6;
}

export type LookupFn = (hostname: string) => Promise<ResolvedAddress[]>;

export interface GuardOptions {
    /** Hosts ("staging.internal" or "staging.internal:8080") that may be private. */
    allowedPrivateHosts?: readonly string[];
    lookup?: LookupFn;
}

/** The URL or host must never be audited. Retrying cannot help. */
export class BlockedTargetError extends Error {
    override name = 'BlockedTargetError';
}

const blockedV4 = new BlockList();
for (const [network, prefix] of [
    ['0.0.0.0', 8], // "this network"
    ['10.0.0.0', 8], // private
    ['100.64.0.0', 10], // carrier-grade NAT
    ['127.0.0.0', 8], // loopback
    ['168.63.129.16', 32], // Azure platform endpoint
    ['169.254.0.0', 16], // link-local, cloud metadata
    ['172.16.0.0', 12], // private
    ['192.0.0.0', 24], // IETF protocol assignments
    ['192.0.2.0', 24], // documentation
    ['192.88.99.0', 24], // 6to4 relay
    ['192.168.0.0', 16], // private
    ['198.18.0.0', 15], // benchmarking
    ['198.51.100.0', 24], // documentation
    ['203.0.113.0', 24], // documentation
    ['224.0.0.0', 4], // multicast
    ['240.0.0.0', 4], // reserved, broadcast
] as const) {
    blockedV4.addSubnet(network, prefix, 'ipv4');
}

// Only 2000::/3 is global unicast. Loopback, unique local, link-local,
// IPv4-mapped and NAT64 addresses are all outside it.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
for (const [network, prefix] of [
    ['2001::', 23], // IETF protocol assignments, includes Teredo
    ['2001:db8::', 32], // documentation
    ['2002::', 16], // 6to4, embeds an IPv4 address
    ['3fff::', 20], // documentation
] as const) {
    blockedV6.addSubnet(network, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
    switch (isIP(address)) {
        case 4:
            return !blockedV4.check(address, 'ipv4');
        case 6:
            return globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6');
        default:
            return false;
    }
}

/** Parses the AUDIT_ALLOWED_PRIVATE_HOSTS environment variable. */
export function parseAllowedHosts(value: string | undefined): string[] {
    return (value ?? '')
        .split(',')
        .map((host) => host.trim().toLowerCase())
        .filter(Boolean);
}

const systemLookup: LookupFn = async (hostname) =>
    (await dnsLookup(hostname, { all: true })) as ResolvedAddress[];

/**
 * Resolves a host and returns the addresses it is safe to connect to. Connect to
 * these addresses, not to the name: a second lookup could answer differently.
 */
export async function resolveTarget(
    hostname: string,
    port: number,
    { allowedPrivateHosts = [], lookup = systemLookup }: GuardOptions = {},
): Promise<ResolvedAddress[]> {
    const host = hostname.toLowerCase().replace(/^\[(.*)\]$/, '$1');
    const family = isIP(host);
    const addresses = family
        ? [{ address: host, family: family as 4 | 6 }]
        : await lookup(host);
    if (addresses.length === 0) throw new Error(`${host} has no address`);

    const allowed =
        allowedPrivateHosts.includes(host) || allowedPrivateHosts.includes(`${host}:${port}`);
    if (!allowed && !addresses.every(({ address }) => isPublicAddress(address))) {
        throw new BlockedTargetError(`${host} is not a public address`);
    }
    return addresses;
}

const MAX_URL_LENGTH = 2048;

/** Checks the form of a URL. Returns it normalised, or throws BlockedTargetError. */
export function parseAuditUrl(value: string): URL {
    if (value.length > MAX_URL_LENGTH) throw new BlockedTargetError('URL is too long');
    let url: URL;
    try {
        url = new URL(value);
    } catch {
        throw new BlockedTargetError('Invalid URL');
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new BlockedTargetError('URL must start with http:// or https://');
    }
    if (url.username || url.password) {
        throw new BlockedTargetError('URL must not contain a username or password');
    }
    return url;
}

export function portOf(url: URL): number {
    return Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
}
