'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { sendRequest } from '@/lib/send-request';

export function ProjectActions({ id, name, busy }: { id: string; name: string; busy: boolean }) {
    const router = useRouter();
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function send(method: string, path: string, body?: unknown) {
        setIsLoading(true);
        const message = await sendRequest(method, path, body);
        setError(message);
        setIsLoading(false);
        if (!message) router.refresh();
    }

    return (
        <div>
            <div className="flex gap-2">
                <Button
                    variant="outline"
                    size="sm"
                    disabled={isLoading || busy}
                    className="flex-1 gap-2 border-slate-700 bg-transparent text-slate-300"
                    onClick={() => send('POST', '/api/scan', { projectId: id })}
                >
                    <RefreshCw aria-hidden className={`w-3.5 h-3.5 ${busy ? 'animate-spin' : ''}`} />
                    {busy ? 'Scanning…' : 'Scan now'}
                </Button>
                <Button
                    variant="ghost"
                    size="sm"
                    disabled={isLoading}
                    aria-label={`Delete ${name}`}
                    className="text-slate-400 hover:text-rose-400"
                    onClick={() => {
                        if (confirm(`Delete "${name}" and all its audits?`)) {
                            void send('DELETE', `/api/projects/${encodeURIComponent(id)}`);
                        }
                    }}
                >
                    <Trash2 aria-hidden className="w-4 h-4" />
                </Button>
            </div>
            {error && <p role="alert" className="mt-2 text-xs text-rose-400">{error}</p>}
        </div>
    );
}
