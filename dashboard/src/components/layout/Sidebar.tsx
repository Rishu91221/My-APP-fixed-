import { NavLink } from 'react-router-dom';
import {
  Activity,
  Archive,
  Building2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  FileLock2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  MapPin,
  Package,
  Server,
  Settings,
  ShieldAlert,
  Shield,
  Smartphone,
  CheckSquare,
} from 'lucide-react';
import { useUiStore } from '@/store/uiStore';
import { useAuthStore } from '@/store/authStore';

export interface SidebarProps {
  onNavigate?: () => void;
}

const NAV_ITEMS = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/devices', label: 'Devices', icon: Cpu, end: false },
  { to: '/tasks', label: 'Tasks', icon: ListChecks, end: false },
  { to: '/approvals', label: 'Approvals', icon: CheckSquare, end: false },
  { to: '/mdm-policies', label: 'MDM Policies', icon: Shield, end: false },
  { to: '/geofences', label: 'Geofences', icon: MapPin, end: false },
  { to: '/tenants', label: 'Tenants', icon: Building2, end: false },
  { to: '/emm', label: 'EMM', icon: Server, end: false },
  { to: '/zero-touch', label: 'Zero-touch', icon: Smartphone, end: false },
  { to: '/artifacts', label: 'Artifacts', icon: Archive, end: false },
  { to: '/apk', label: 'APK Builder', icon: Package, end: false },
  { to: '/loot', label: 'Loot Vault', icon: FileLock2, end: false },
  { to: '/audit', label: 'Audit Chain', icon: Activity, end: false },
  { to: '/deadman', label: 'Deadman', icon: ShieldAlert, end: false },
  { to: '/device-owner', label: 'Device Owner', icon: Shield, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

export function Sidebar({ onNavigate }: SidebarProps) {
  const collapsed = useUiStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useUiStore((s) => s.toggleSidebar);
  const user = useAuthStore((s) => s.user);
  const logout = useAuthStore((s) => s.logout);

  return (
    <aside
      className={`h-full min-h-screen bg-[#111827] border-r border-[#1E293B] flex flex-col justify-between transition-all duration-150 font-mono select-none ${
        collapsed ? 'w-[68px]' : 'w-60'
      }`}
    >
      <div>
        <div className="h-14 px-3.5 border-b border-[#1E293B] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/35 flex items-center justify-center text-[#38BDF8] shrink-0">
              <Shield className="w-4 h-4" />
            </div>
            {!collapsed && (
              <div className="min-w-0">
                <div className="text-xs font-bold tracking-wider text-[#F1F5F9] truncate">
                  OPS TERMINAL
                </div>
                <div className="text-[10px] text-[#38BDF8] truncate">C2 / TELEMETRY</div>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={toggleSidebar}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden lg:flex p-1.5 rounded hover:bg-[#1A253A] text-[#94A3B8] hover:text-[#F1F5F9]"
          >
            {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        </div>

        <nav className="p-2.5 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs transition-colors ${
                    isActive
                      ? 'bg-[#38BDF8]/15 text-[#38BDF8] border border-[#38BDF8]/30 font-semibold'
                      : 'text-[#94A3B8] hover:bg-[#131B2A] hover:text-[#F1F5F9] border border-transparent'
                  }`
                }
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="p-3 border-t border-[#1E293B] space-y-2">
        {!collapsed && user && (
          <div className="px-2.5 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-xs">
            <div className="font-semibold text-[#F1F5F9] truncate">
              {user.username || user.email || user.id}
            </div>
            <div className="text-[10px] text-[#22C55E] uppercase">{user.role}</div>
          </div>
        )}

        <button
          type="button"
          onClick={() => logout('Signed out by operator')}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg bg-[#131B2A] hover:bg-[#F43F5E]/15 border border-[#1E293B] hover:border-[#F43F5E]/40 text-xs text-[#94A3B8] hover:text-[#F43F5E] transition-colors"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>Sign Out</span>}
        </button>
      </div>
    </aside>
  );
}