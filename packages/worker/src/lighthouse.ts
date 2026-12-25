import lighthouse from 'lighthouse';
import puppeteer from 'puppeteer';
import { parseAuditUrl, portOf, resolveTarget, type GuardOptions } from '@perf-patrol/core';

export interface AuditOutcome {
    score: number;
    report: unknown;
}

interface LighthouseReport {
    runtimeError?: { code: string; message: string };
    categories: Record<string, { score: number | null } | undefined>;
}

/** Turns a Lighthouse report into a 0-100 score, or throws if there is none. */
export function scoreOf(report: LighthouseReport): number {
    if (report.runtimeError) {
        throw new Error(`${report.runtimeError.code}: ${report.runtimeError.message}`);
    }
    const score = report.categories.performance?.score;
    if (score == null) throw new Error('Lighthouse could not compute a performance score');
    return Math.round(score * 100);
}

export interface RunOptions {
    proxyPort: number;
    timeoutMs: number;
    guard?: GuardOptions;
    noSandbox?: boolean;
}

export async function runLighthouse(
    target: string,
    { proxyPort, timeoutMs, guard, noSandbox = false }: RunOptions,
): Promise<AuditOutcome> {
    // The proxy enforces this for every connection. Checking first gives a clear
    // error without starting a browser.
    const url = parseAuditUrl(target);
    await resolveTarget(url.hostname, portOf(url), guard);

    const browser = await puppeteer.launch({
        headless: true,
        args: [
            `--proxy-server=http://127.0.0.1:${proxyPort}`,
            // Chrome skips the proxy for loopback addresses unless told not to.
            '--proxy-bypass-list=<-loopback>',
            // WebRTC could otherwise send UDP around the proxy.
            '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
            '--disable-dev-shm-usage',
            '--disable-gpu',
            ...(noSandbox ? ['--no-sandbox', '--disable-setuid-sandbox'] : []),
        ],
    });
    let timer: NodeJS.Timeout | undefined;
    try {
        const timeout = new Promise<never>((_resolve, reject) => {
            timer = setTimeout(
                () => reject(new Error(`Audit took longer than ${timeoutMs / 1000}s`)),
                timeoutMs,
            );
        });
        const result = await Promise.race([
            lighthouse(url.href, {
                port: Number(new URL(browser.wsEndpoint()).port),
                output: 'json',
                onlyCategories: ['performance'],
                disableFullPageScreenshot: true,
                logLevel: 'error',
            }),
            timeout,
        ]);
        if (!result) throw new Error('Lighthouse returned no result');
        return { score: scoreOf(result.lhr), report: result.lhr };
    } finally {
        clearTimeout(timer);
        await browser.close();
    }
}
