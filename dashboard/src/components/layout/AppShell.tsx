import { useEffect } from 'react';
import { Outlet, useNavigate } from 'react-router-dom';
import {
  Activity,
  Cpu,
  FileLock2,
  LayoutDashboard,
  ListChecks,
  Search,
  Settings as SettingsIcon,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { useUiStore } from '@/store/uiStore';
import { useDeviceStore } from '@/store/deviceStore';

function CommandPaletteModal() {
  const open = useUiStore((s) => s.commandPaletteOpen);
  const setOpen = useUiStore((s) => s.setCommandPaletteOpen);
  const devices = useDeviceStore((s) => s.devices);
  const navigate = useNavigate();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen(!useUiStore.getState().commandPaletteOpen);
      } else if (e.key === 'Escape' && useUiStore.getState().commandPaletteOpen) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [setOpen]);

  if (!open) return null;

  const quickRoutes = [
    { label: 'Command Overview', path: '/', icon: <LayoutDashboard className="w-4 h-4 text-[#38BDF8]" /> },
    { label: 'Device Fleet', path: '/devices', icon: <Cpu className="w-4 h-4 text-[#22C55E]" /> },
    { label: 'Task Ledger', path: '/tasks', icon: <ListChecks className="w-4 h-4 text-[#F59E0B]" /> },
    { label: 'Encrypted Loot Vault', path: '/loot', icon: <FileLock2 className="w-4 h-4 text-[#38BDF8]" /> },
    { label: 'Audit Chain & Merkle', path: '/audit', icon: <Activity className="w-4 h-4 text-[#22C55E]" /> },
    { label: 'Deadman Shamir Switch', path: '/deadman', icon: <ShieldAlert className="w-4 h-4 text-[#F43F5E]" /> },
    { label: 'Device Owner', path: '/device-owner', icon: <ShieldAlert className="w-4 h-4 text-[#38BDF8]" /> },
    { label: 'Operator Settings', path: '/settings', icon: <SettingsIcon className="w-4 h-4 text-[#94A3B8]" /> },
  ];

  const go = (to: string) => {
    setOpen(false);
    navigate(to);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-start justify-center pt-20 p-4 font-mono"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg rounded-xl bg-[#131B2A] border border-[#334155] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1E293B]">
          <div className="flex items-center gap-2 text-xs text-[#38BDF8]">
            <Terminal className="w-4 h-4" />
            <span>QUICK COMMAND JUMP</span>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[#94A3B8] hover:text-[#F1F5F9]"
            aria-label="Close command palette"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-3 space-y-3 max-h-[65vh] overflow-y-auto text-xs">
          <div>
            <div className="px-2 py-1 text-[10px] uppercase text-[#94A3B8]">Views</div>
            <div className="space-y-1">
              {quickRoutes.map((r) => (
                <button
                  key={r.path}
                  type="button"
                  onClick={() => go(r.path)}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#1A253A] text-left text-[#F1F5F9]"
                >
                  <span className="flex items-center gap-2.5">
                    {r.icon}
                    <span>{r.label}</span>
                  </span>
                  <span className="text-[10px] text-[#64748B]">{r.path}</span>
                </button>
              ))}
            </div>
          </div>

          {devices.length > 0 && (
            <div>
              <div className="px-2 py-1 text-[10px] uppercase text-[#94A3B8]">
                Endpoints ({devices.length})
              </div>
              <div className="space-y-1">
                {devices.slice(0, 8).map((dev) => (
                  <button
                    key={dev.id}
                    type="button"
                    onClick={() => go(`/devices/${dev.id}`)}
                    className="w-full flex items-center justify-between px-3 py-2 rounded-lg hover:bg-[#1A253A] text-left text-[#F1F5F9]"
                  >
                    <span className="truncate">{dev.label || dev.id}</span>
                    <span className="text-[10px] text-[#38BDF8]">{dev.id.slice(0, 12)}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2 border-t border-[#1E293B] bg-[#0B0F17] flex items-center justify-between text-[10px] text-[#94A3B8]">
          <span className="flex items-center gap-1">
            <Search className="w-3 h-3 text-[#38BDF8]" />
            <span>Press Esc to dismiss</span>
          </span>
          <span>Ctrl/Cmd + K</span>
        </div>
      </div>
    </div>
  );
}

export function AppShell() {
  const mobileMenuOpen = useUiStore((s) => s.mobileMenuOpen);
  const setMobileMenuOpen = useUiStore((s) => s.setMobileMenuOpen);

  return (
    <div className="min-h-screen bg-[#0B0F17] text-[#F1F5F9] flex">
      <div className="hidden lg:block shrink-0">
        <Sidebar />
      </div>

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative z-10">
            <Sidebar onNavigate={() => setMobileMenuOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex-1 min-w-0 flex flex-col">
        <Header />
        <main className="flex-1 p-4 sm:p-6 tactical-grid">
          <div className="max-w-[1600px] mx-auto">
            <Outlet />
          </div>
        </main>
      </div>

      <CommandPaletteModal />
    </div>
  );
}
