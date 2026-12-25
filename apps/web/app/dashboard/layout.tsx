import { Suspense } from 'react';
import Link from 'next/link';
import { LayoutDashboard } from 'lucide-react';
import { AddProjectModal } from '@/components/add-project-modal';
import { DashboardNav } from '@/components/dashboard-nav';
import { getWorkerStatus, type WorkerStatus } from '@/lib/queue';
import { requireAccess } from '@/lib/require-access';

export const dynamic = 'force-dynamic';

export default async function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    await requireAccess();

    return (
        <div className="flex min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-emerald-500/30">
            {/* ─── Sidebar ─── */}
            <aside className="hidden md:flex w-64 border-r border-slate-800/60 flex-col fixed inset-y-0 left-0 bg-slate-950/80 backdrop-blur-xl z-50">
                <div className="p-6 border-b border-slate-800/60">
                    <Logo />
                </div>
                <DashboardNav className="flex-1 p-4 space-y-1" />
                <div className="p-4 border-t border-slate-800/60">
                    <Suspense fallback={<WorkerBadge label="Checking" />}>
                        <WorkerBadgeLive />
                    </Suspense>
                </div>
            </aside>

            {/* ─── Main Area ─── */}
            <div className="flex-1 min-w-0 md:ml-64">
                <header className="h-16 border-b border-slate-800/60 bg-slate-950/60 backdrop-blur-md flex items-center justify-between md:justify-end px-4 md:px-8 sticky top-0 z-40">
                    <div className="md:hidden"><Logo /></div>
                    <AddProjectModal />
                </header>
                <DashboardNav className="md:hidden flex gap-1 px-2 py-2 border-b border-slate-800/60" />
                <main className="mx-auto max-w-7xl px-4 md:px-8 py-8">
                    {children}
                </main>
            </div>
        </div>
    );
}

function Logo() {
    return (
        <Link href="/dashboard" className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center">
                <LayoutDashboard aria-hidden className="w-4 h-4 text-white" />
            </div>
            <span className="font-bold text-lg tracking-tight text-slate-100">Perf-Patrol</span>
        </Link>
    );
}

const workerBadges: Record<WorkerStatus, { label: string; dot: string }> = {
    online: { label: 'Online', dot: 'bg-emerald-500 animate-pulse' },
    offline: { label: 'Offline', dot: 'bg-rose-500' },
    unknown: { label: 'Unknown', dot: 'bg-amber-500' },
};

async function WorkerBadgeLive() {
    return <WorkerBadge {...workerBadges[await getWorkerStatus()]} />;
}

function WorkerBadge({ label, dot = 'bg-slate-600' }: { label: string; dot?: string }) {
    return (
        <div className="flex items-center gap-3 p-3 rounded-lg bg-slate-900/50 border border-slate-800/40">
            <div className={`w-2 h-2 rounded-full ${dot}`} />
            <span className="text-xs font-mono text-slate-400">Worker: {label}</span>
        </div>
    );
}
