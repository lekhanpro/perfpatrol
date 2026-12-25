import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
    Activity, AlertTriangle, CheckCircle, TrendingUp, XCircle,
    Globe, Clock,
} from 'lucide-react';
import { getPrisma } from '@perf-patrol/database';
import { AutoRefresh } from '@/components/auto-refresh';
import { getOverview } from '@/lib/dashboard-data';
import { scoreSurface, scoreText, timeAgo } from '@/lib/format';
import { requireAccess } from '@/lib/require-access';
import { PerformanceChart } from '@/components/performance-chart';

export const dynamic = 'force-dynamic';

const statusBadge = {
    PENDING: 'bg-blue-500/15 text-blue-400 border-blue-500/20',
    PROCESSING: 'bg-blue-500/15 text-blue-400 border-blue-500/20',
    COMPLETED: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20',
    FAILED: 'bg-rose-500/15 text-rose-400 border-rose-500/20',
};

export default async function DashboardPage() {
    await requireAccess();
    const {
        totalScans, criticalAudits, failedAudits, averageScore, chart, recentScans,
    } = await getOverview(getPrisma());
    const isRunning = recentScans.some((s) => s.status === 'PENDING' || s.status === 'PROCESSING');

    const chartData = chart.map((a) => ({
        date: a.createdAt.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        score: a.score,
    }));

    return (
        <div className="space-y-8 animate-fade-in">
            {isRunning && <AutoRefresh />}
            <div>
                <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Overview</h1>
                <p className="text-sm text-slate-400 mt-1">Monitor your web performance across all projects.</p>
            </div>

            {/* Stats Grid */}
            <section className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
                <StatCard title="Avg Performance" value={averageScore === null ? '–' : String(averageScore)} sub={averageScore === null ? 'No data' : 'All completed audits'} icon={<TrendingUp className="h-4 w-4" />} iconColor="text-emerald-400" iconBg="bg-emerald-500/10" />
                <StatCard title="Total Scans" value={String(totalScans)} sub="All time" icon={<Globe className="h-4 w-4" />} iconColor="text-blue-400" iconBg="bg-blue-500/10" />
                <StatCard title="Critical Scores" value={String(criticalAudits)} sub="Audits below 50" icon={<AlertTriangle className="h-4 w-4" />} iconColor="text-rose-400" iconBg="bg-rose-500/10" />
                <StatCard title="Failed Audits" value={String(failedAudits)} sub="Could not be measured" icon={<XCircle className="h-4 w-4" />} iconColor="text-amber-400" iconBg="bg-amber-500/10" />
            </section>

            {/* Chart + Activity */}
            <section className="grid grid-cols-1 gap-6 lg:grid-cols-7">
                <Card className="lg:col-span-4 border-slate-800/60 bg-slate-900/40 backdrop-blur-sm">
                    <CardHeader>
                        <div className="flex items-center justify-between">
                            <div>
                                <CardTitle className="text-lg text-slate-100">Performance Trend</CardTitle>
                                <CardDescription className="text-slate-400">Last {chartData.length} audits</CardDescription>
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="pl-2 h-[320px]">
                        <PerformanceChart data={chartData} />
                    </CardContent>
                </Card>

                <Card className="lg:col-span-3 border-slate-800/60 bg-slate-900/40 backdrop-blur-sm">
                    <CardHeader>
                        <CardTitle className="text-lg text-slate-100">Recent Activity</CardTitle>
                        <CardDescription className="text-slate-400">Latest audit results</CardDescription>
                    </CardHeader>
                    <CardContent>
                        <div className="space-y-3">
                            {recentScans.map((scan) => (
                                <div key={scan.id} className="flex items-center justify-between p-3 rounded-lg border border-slate-800/40 hover:border-slate-700/60 hover:bg-slate-800/30 transition-all duration-200 group">
                                    <div className="flex items-center gap-3 min-w-0">
                                        <div className={`p-2 rounded-lg border ${scoreSurface(scan.score)}`}>
                                            {scan.status === 'FAILED'
                                                ? <XCircle className="w-4 h-4 text-rose-400" />
                                                : scan.score === null
                                                    ? <Activity className="w-4 h-4 text-blue-400 animate-pulse" />
                                                    : scan.score >= 50
                                                        ? <CheckCircle className="w-4 h-4" />
                                                        : <AlertTriangle className="w-4 h-4" />}
                                        </div>
                                        <div className="min-w-0">
                                            <p className="text-sm font-medium text-slate-200 truncate group-hover:text-white transition-colors">{scan.project.name}</p>
                                            <p className="text-xs text-slate-400 truncate">{scan.project.url}</p>
                                            {scan.status === 'FAILED' && scan.errorMsg && <p className="text-xs text-rose-400 mt-1 line-clamp-2 break-words">{scan.errorMsg}</p>}
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-3 shrink-0 ml-3">
                                        {scan.score !== null && <span className={`text-lg font-bold tabular-nums ${scoreText(scan.score)}`}>{scan.score}</span>}
                                        <div className="flex flex-col items-end">
                                            <Badge className={statusBadge[scan.status]}>{scan.status}</Badge>
                                            <span className="text-[10px] text-slate-400 mt-1 flex items-center gap-1"><Clock className="w-2.5 h-2.5" />{timeAgo(scan.createdAt)}</span>
                                        </div>
                                    </div>
                                </div>
                            ))}
                            {recentScans.length === 0 && <div className="text-center py-8 text-slate-400 text-sm">No scans yet. Create a project to start.</div>}
                        </div>
                    </CardContent>
                </Card>
            </section>
        </div>
    );
}

function StatCard({ title, value, sub, icon, iconColor, iconBg }: {
    title: string; value: string; sub: string;
    icon: React.ReactNode; iconColor: string; iconBg: string;
}) {
    return (
        <Card className="border-slate-800/60 bg-slate-900/40 backdrop-blur-sm hover:bg-slate-900/60 hover:border-slate-700/60 transition-all duration-200 group">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium text-slate-400 group-hover:text-slate-300 transition-colors">{title}</CardTitle>
                <div className={`p-2 rounded-lg ${iconBg}`}><span className={iconColor}>{icon}</span></div>
            </CardHeader>
            <CardContent>
                <div className="text-3xl font-bold text-slate-100 tabular-nums">{value}</div>
                <p className="text-xs text-slate-400 mt-1.5"><span className="text-emerald-400 font-medium">{sub}</span></p>
            </CardContent>
        </Card>
    );
}
