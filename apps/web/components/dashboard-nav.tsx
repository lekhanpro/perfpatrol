'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Database, FileText, LayoutDashboard } from 'lucide-react';

const navItems = [
    { href: '/dashboard', icon: LayoutDashboard, label: 'Overview' },
    { href: '/dashboard/projects', icon: Database, label: 'Projects' },
];

const base = 'flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 group border';
const idle = 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/50 border-transparent';

export function DashboardNav({ className }: { className?: string }) {
    const pathname = usePathname();
    return (
        <nav aria-label="Main" className={className}>
            {navItems.map((item) => {
                const isActive = pathname === item.href;
                return (
                    <Link
                        key={item.href}
                        href={item.href}
                        aria-current={isActive ? 'page' : undefined}
                        className={`${base} ${isActive
                            ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                            : idle
                            }`}
                    >
                        <item.icon aria-hidden className="w-[18px] h-[18px]" />
                        {item.label}
                    </Link>
                );
            })}
            <a
                href="https://github.com/lekhanpro/perfpatrol#readme"
                target="_blank"
                rel="noopener"
                className={`${base} ${idle}`}
            >
                <FileText aria-hidden className="w-[18px] h-[18px]" />
                Docs
            </a>
        </nav>
    );
}
