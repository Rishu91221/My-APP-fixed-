import { useLocation } from 'react-router-dom';
import { Command, Menu, Radio, UserCheck } from 'lucide-react';
import { useUiStore } from '@/store/uiStore';
import { useAuthStore } from '@/store/authStore';
import { useStreamStore } from '@/store/streamStore';

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Command Overview',
  '/devices': 'Device Fleet',
  '/tasks': 'Task Ledger',
  '/loot': 'Encrypted Loot Vault',
  '/audit': 'Audit Chain & Merkle Proofs',
  '/device-owner': 'Device Owner',
  '/deadman': 'Deadman Shamir Switch',
  '/settings': 'Operator Settings',
};

export function Header() {
  const { pathname } = useLocation();
  const setMobileMenuOpen = useUiStore((s) => s.setMobileMenuOpen);
  const setCommandPaletteOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const user = useAuthStore((s) => s.user);
  const wsState = useStreamStore((s) => s.connectionState);

  const pageTitle =
    ROUTE_TITLES[pathname] ??
    (pathname.startsWith('/devices/') ? 'Endpoint Workbench' : 'Command Console');

  const wsBadge =
    wsState === 'connected'
      ? { label: 'WS CONNECTED', color: 'text-[#22C55E] border-[#22C55E]/35 bg-[#22C55E]/10' }
      : wsState === 'reconnecting' || wsState === 'connecting'
        ? { label: 'WS SYNCING', color: 'text-[#F59E0B] border-[#F59E0B]/35 bg-[#F59E0B]/10' }
        : { label: 'WS STANDBY', color: 'text-[#94A3B8] border-[#1E293B] bg-[#0B0F17]' };

  return (
    <header className="h-14 px-4 sm:px-6 bg-[#111827]/95 backdrop-blur-xs border-b border-[#1E293B] flex items-center justify-between gap-3 font-mono sticky top-0 z-20">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Open navigation menu"
          className="lg:hidden p-1.5 rounded bg-[#131B2A] border border-[#1E293B] text-[#94A3B8] hover:text-[#F1F5F9]"
        >
          <Menu className="w-4 h-4" />
        </button>

        <span className="text-xs sm:text-sm font-bold tracking-wide text-[#F1F5F9] truncate">
          {pageTitle}
        </span>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={() => setCommandPaletteOpen(true)}
          className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#131B2A] border border-[#1E293B] text-[11px] text-[#94A3B8] hover:text-[#F1F5F9]"
        >
          <Command className="w-3 h-3 text-[#38BDF8]" />
          <span>Jump</span>
          <kbd className="text-[10px] text-[#64748B]">⌘K</kbd>
        </button>

        <div className={`flex items-center gap-1.5 px-2.5 py-1 rounded border text-[10px] font-semibold ${wsBadge.color}`}>
          <Radio className="w-3 h-3" />
          <span>{wsBadge.label}</span>
        </div>

        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#131B2A] border border-[#1E293B] text-[11px] text-[#F1F5F9]">
          <UserCheck className="w-3.5 h-3.5 text-[#38BDF8]" />
          <span className="truncate max-w-[140px]">
            {user?.username || user?.email || user?.id || 'operator'}
          </span>
        </div>
      </div>
    </header>
  );
}
