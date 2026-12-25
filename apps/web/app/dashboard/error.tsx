'use client';

import { Button } from '@/components/ui/button';

export default function DashboardError() {
    return (
        <div role="alert" className="flex flex-col items-center py-16 text-center">
            <h1 className="text-lg font-medium text-slate-200">The data could not be loaded</h1>
            <p className="text-sm text-slate-400 mt-1 mb-6">
                Check that the database is running and that its migrations are applied.
            </p>
            <Button onClick={() => window.location.reload()} className="bg-emerald-700 hover:bg-emerald-600 text-white">
                Try again
            </Button>
        </div>
    );
}
