import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { game } from '../store/game';

export function Logo({ small = false }: { small?: boolean }) {
  return (
    <div className="flex items-center gap-3 select-none">
      <div className={`relative ${small ? 'w-8 h-8' : 'w-12 h-12'} rounded bg-rc-red flex items-center justify-center shadow-[0_0_24px_rgba(225,6,0,.45)]`}>
        <svg viewBox="0 0 24 24" className={small ? 'w-5 h-5' : 'w-7 h-7'} fill="none" stroke="white" strokeWidth="2.2"><path d="M4 21V4" /><path d="M4 4h13l-2.5 4L17 12H4" /></svg>
      </div>
      <div className="leading-none">
        <div className={`${small ? 'text-lg' : 'text-3xl'} font-black tracking-[0.12em]`}>RACE<span className="text-rc-red">CONTROL</span></div>
        {!small && <div className="text-[11px] uppercase tracking-[0.35em] text-rc-muted mt-1">Rennleiter-Simulation</div>}
      </div>
    </div>
  );
}

export function ScreenShell({ title, children, right }: { title: string; children: React.ReactNode; right?: React.ReactNode }) {
  return (
    <div className="min-h-full carbon">
      <header className="sticky top-0 z-20 bg-[#0a0b0dee] backdrop-blur border-b border-rc-line">
        <div className="max-w-7xl mx-auto px-4 h-14 flex items-center gap-4">
          <button className="btn btn-sm shrink-0" onClick={() => game.setScreen('menu')}><ArrowLeft size={14} /><span className="hidden sm:inline">Hauptmenü</span></button>
          <div className="hidden md:block"><Logo small /></div>
          <div className="hidden md:block h-6 w-px bg-rc-line" />
          <h1 className="text-sm sm:text-lg font-bold uppercase tracking-widest truncate min-w-0">{title}</h1>
          <div className="ml-auto flex items-center gap-2 shrink-0">{right}</div>
        </div>
        <div className="h-0.5 stripe-red opacity-70" />
      </header>
      <main className="max-w-7xl mx-auto px-4 py-6">{children}</main>
    </div>
  );
}
