export function timeAgo(date: Date, now: Date = new Date()): string {
    const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);
    for (const [unit, size] of [
        ['y', 31_536_000], ['mo', 2_592_000], ['d', 86_400], ['h', 3600], ['m', 60],
    ] as const) {
        if (seconds >= size) return `${Math.floor(seconds / size)}${unit} ago`;
    }
    return 'Just now';
}

/** Lighthouse's own bands: 90 and up is good, below 50 is poor. */
export function scoreText(score: number | null): string {
    if (score === null) return 'text-slate-400';
    if (score >= 90) return 'text-emerald-400';
    if (score >= 50) return 'text-amber-400';
    return 'text-rose-400';
}

export function scoreSurface(score: number | null): string {
    if (score === null) return 'bg-slate-500/10 text-slate-400 border-slate-500/20';
    if (score >= 90) return 'bg-emerald-500/15 text-emerald-400 border-emerald-500/20';
    if (score >= 50) return 'bg-amber-500/15 text-amber-400 border-amber-500/20';
    return 'bg-rose-500/15 text-rose-400 border-rose-500/20';
}

export function scoreLabel(score: number): string {
    if (score >= 90) return 'Excellent';
    if (score >= 70) return 'Good';
    if (score >= 50) return 'Needs Work';
    return 'Critical';
}
