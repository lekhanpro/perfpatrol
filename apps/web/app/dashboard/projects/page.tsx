import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Globe, Clock, TrendingUp, BarChart3 } from 'lucide-react';
import { getPrisma } from '@perf-patrol/database';
import { AutoRefresh } from '@/components/auto-refresh';
import { ProjectActions } from '@/components/project-actions';
import { getProjects } from '@/lib/dashboard-data';
import { scoreLabel, scoreSurface, scoreText, timeAgo } from '@/lib/format';
import { requireAccess } from '@/lib/require-access';

export const dynamic = 'force-dynamic';

export default async function ProjectsPage() {
    await requireAccess();
    const projects = await getProjects(getPrisma());
    const isRunning = (status?: string) => status === 'PENDING' || status === 'PROCESSING';

    return (
        <div className="space-y-8 animate-fade-in">
            {projects.some((p) => isRunning(p.latestAudit?.status)) && <AutoRefresh />}
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-2xl font-bold text-slate-100 tracking-tight">Projects</h1>
                    <p className="text-sm text-slate-400 mt-1">
                        {projects.length} project{projects.length !== 1 ? 's' : ''} being monitored
                    </p>
                </div>
            </div>

            {projects.length === 0 ? (
                <Card className="border-slate-800/60 bg-slate-900/40 backdrop-blur-sm">
                    <CardContent className="flex flex-col items-center justify-center py-16">
                        <BarChart3 className="w-12 h-12 text-slate-600 mb-4" />
                        <p className="text-lg font-medium text-slate-300">No projects yet</p>
                        <p className="text-sm text-slate-400 mt-1">
                            Click &quot;New Project&quot; to start monitoring a website.
                        </p>
                    </CardContent>
                </Card>
            ) : (
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                    {projects.map((project) => {
                        const { latestAudit, latestScore } = project;

                        return (
                            <Card
                                key={project.id}
                                className="border-slate-800/60 bg-slate-900/40 backdrop-blur-sm hover:bg-slate-900/60 hover:border-slate-700/60 transition-all duration-200 group"
                            >
                                <CardHeader className="pb-3">
                                    <div className="flex items-start justify-between">
                                        <div className="min-w-0 flex-1">
                                            <CardTitle className="text-base font-semibold text-slate-100 group-hover:text-white transition-colors truncate">
                                                {project.name}
                                            </CardTitle>
                                            <div className="flex items-center gap-1.5 mt-1.5">
                                                <Globe className="w-3 h-3 text-slate-400 shrink-0" />
                                                <span className="text-xs text-slate-400 truncate">
                                                    {project.url}
                                                </span>
                                            </div>
                                        </div>
                                    </div>
                                </CardHeader>

                                <CardContent className="space-y-4">
                                    {/* Latest Score */}
                                    <div className="flex items-center justify-between">
                                        <div>
                                            {latestScore !== null ? (
                                                <div className="flex items-baseline gap-1.5">
                                                    <span className={`text-3xl font-bold tabular-nums ${scoreText(latestScore)}`}>
                                                        {latestScore}
                                                    </span>
                                                    <span className="text-sm text-slate-400">/100</span>
                                                </div>
                                            ) : (
                                                <span className="text-sm text-slate-400">No scores yet</span>
                                            )}
                                        </div>
                                        {latestScore !== null && (
                                            <Badge className={scoreSurface(latestScore)}>
                                                {scoreLabel(latestScore)}
                                            </Badge>
                                        )}
                                    </div>

                                    {/* Mini Score Bar */}
                                    {project.history.length > 1 && (
                                        <div className="flex items-end gap-0.5 h-8">
                                            {project.history.slice(-8).map(({ id, score }) => {
                                                const height = Math.max((score / 100) * 100, 10);
                                                const color = score >= 90
                                                    ? 'bg-emerald-500'
                                                    : score >= 50
                                                        ? 'bg-amber-500'
                                                        : 'bg-rose-500';
                                                return (
                                                    <div
                                                        key={id}
                                                        className={`flex-1 rounded-sm ${color} opacity-60 group-hover:opacity-100 transition-opacity`}
                                                        style={{ height: `${height}%` }}
                                                        title={`Score: ${score}`}
                                                    />
                                                );
                                            })}
                                        </div>
                                    )}

                                    {/* Footer Meta */}
                                    <div className="flex items-center justify-between pt-2 border-t border-slate-800/40">
                                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                                            <TrendingUp className="w-3 h-3" />
                                            <span>{project.scanCount} scan{project.scanCount !== 1 ? 's' : ''}</span>
                                        </div>
                                        <div className="flex items-center gap-1.5 text-xs text-slate-400">
                                            <Clock className="w-3 h-3" />
                                            <span>
                                                {latestAudit
                                                    ? timeAgo(latestAudit.createdAt)
                                                    : 'Never'}
                                            </span>
                                        </div>
                                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-5 border-slate-700 text-slate-400">
                                            {project.frequency}
                                        </Badge>
                                    </div>

                                    {latestAudit?.status === 'FAILED' && (
                                        <p className="text-xs text-rose-400">The latest scan failed.</p>
                                    )}
                                    <ProjectActions
                                        id={project.id}
                                        name={project.name}
                                        busy={isRunning(latestAudit?.status)}
                                    />
                                </CardContent>
                            </Card>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
