import { describe, expect, it } from 'vitest';
import {
    BlockedTargetError, isPublicAddress, parseAllowedHosts, parseAuditUrl, resolveTarget,
    type LookupFn,
} from '../src';

const answers = (...list: string[]): LookupFn => async () =>
    list.map((address) => ({ address, family: address.includes(':') ? 6 : 4 }));

describe('isPublicAddress', () => {
    it.each(['1.1.1.1', '93.184.216.34', '172.32.0.1', '100.128.0.1', '2606:4700::1111'])(
        'accepts %s', (address) => expect(isPublicAddress(address)).toBe(true),
    );

    it.each([
        '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '127.8.8.8', '169.254.169.254',
        '172.16.0.1', '172.31.255.255', '192.168.1.1', '198.18.0.1', '224.0.0.1',
        '255.255.255.255', '168.63.129.16',
        '::', '::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8', '64:ff9b::a00:1', 'fc00::1',
        'fd00:ec2::254', 'fe80::1', 'fe80::1%eth0', 'ff02::1', '2001::1', '2002:7f00:1::',
        '2001:db8::1', 'not-an-address', '',
    ])('refuses %s', (address) => expect(isPublicAddress(address)).toBe(false));
});

describe('parseAuditUrl', () => {
    it('normalises a valid URL', () => {
        expect(parseAuditUrl('HTTPS://Example.com').href).toBe('https://example.com/');
    });

    it.each([
        'nope', 'file:///etc/passwd', 'javascript:alert(1)', 'chrome://version',
        'ftp://example.com', 'data:text/html,x', 'https://user:pw@example.com',
        `https://example.com/${'a'.repeat(2048)}`,
    ])('refuses %.40s', (url) => expect(() => parseAuditUrl(url)).toThrow(BlockedTargetError));
});

describe('resolveTarget', () => {
    it('returns the addresses of a public host', async () => {
        await expect(resolveTarget('example.com', 443, { lookup: answers('93.184.216.34') }))
            .resolves.toEqual([{ address: '93.184.216.34', family: 4 }]);
    });

    it('refuses a name that points to a private address', async () => {
        await expect(resolveTarget('evil.test', 80, { lookup: answers('10.0.0.5') }))
            .rejects.toThrow(BlockedTargetError);
    });

    it('refuses a name with one private address among public ones', async () => {
        await expect(resolveTarget('evil.test', 80, { lookup: answers('1.1.1.1', '::1') }))
            .rejects.toThrow(BlockedTargetError);
    });

    it.each([
        'http://127.0.0.1', 'http://2130706433', 'http://0x7f.1', 'http://0177.0.0.1',
        'http://[::1]', 'http://[::ffff:169.254.169.254]', 'http://169.254.169.254',
    ])('refuses the literal address in %s', async (url) => {
        await expect(resolveTarget(new URL(url).hostname, 80)).rejects.toThrow(BlockedTargetError);
    });

    it('allows a listed private host, and only on the listed port', async () => {
        const options = {
            allowedPrivateHosts: parseAllowedHosts(' Staging.internal:8080, wiki.internal ,'),
            lookup: answers('10.0.0.5'),
        };
        await expect(resolveTarget('staging.internal', 8080, options)).resolves.toHaveLength(1);
        await expect(resolveTarget('WIKI.internal', 1234, options)).resolves.toHaveLength(1);
        await expect(resolveTarget('staging.internal', 5432, options))
            .rejects.toThrow(BlockedTargetError);
        await expect(resolveTarget('x.staging.internal', 8080, options))
            .rejects.toThrow(BlockedTargetError);
    });
});
