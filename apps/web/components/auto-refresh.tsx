'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

/** Reloads the server data every few seconds. Render it only while audits are running. */
export function AutoRefresh({ interval = 5000 }: { interval?: number }) {
    const router = useRouter();
    useEffect(() => {
        const timer = setInterval(() => router.refresh(), interval);
        return () => clearInterval(timer);
    }, [router, interval]);
    return null;
}
