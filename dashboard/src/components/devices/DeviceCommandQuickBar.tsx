import { Compass, Network, Radio, Terminal } from 'lucide-react';
import { useCreateTask } from '@/hooks/useTasks';

export interface DeviceCommandQuickBarProps {
  deviceId: string;
  disabled?: boolean;
}

// Capability names must match backend CAPABILITY_ALLOWLIST and Android ModuleRegistry.
const QUICK_COMMANDS = [
  { capability: 'device_info', label: 'System Info', icon: Terminal },
  { capability: 'network', label: 'Network Scan', icon: Network },
  { capability: 'location', label: 'Location Fix', icon: Compass },
  { capability: 'ping', label: 'Heartbeat Ping', icon: Radio },
] as const;

export function DeviceCommandQuickBar({ deviceId, disabled = false }: DeviceCommandQuickBarProps) {
  const createTask = useCreateTask();

  return (
    <div className="flex flex-wrap items-center gap-2 font-mono">
      {QUICK_COMMANDS.map((cmd) => {
        const Icon = cmd.icon;
        return (
          <button
            key={cmd.capability}
            type="button"
            disabled={disabled || createTask.isPending}
            onClick={() =>
              createTask.mutate({
                device_id: deviceId,
                capability: cmd.capability,
                priority: 5,
                payload: {},
              })
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] disabled:opacity-50 border border-[#1E293B] hover:border-[#38BDF8]/40 text-xs text-[#F1F5F9] transition-colors"
          >
            <Icon className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>{cmd.label}</span>
          </button>
        );
      })}
    </div>
  );
}
