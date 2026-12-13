import React, { useState } from 'react';
import { CommandResultView } from '@/components/devices/ResultViewers';
import { WorkspaceCard } from './DeviceWorkspaceShell';
import { useModuleRunner } from './useModuleRunner';

const CAPS = [
  'clipboard', 'clipboard_set', 'notify_send', 'open_url', 'intent_launch',
  'tts_speak', 'speech_recognize', 'vibrate', 'vibrate_pattern',
  'brightness', 'ringer_volume', 'flashlight',
];

type Props = { deviceId: string; disabled?: boolean };

export function ControlsWorkspace({ deviceId, disabled }: Props) {
  const { run, busy, error, results } = useModuleRunner(deviceId, CAPS);
  const [text, setText] = useState('Hello from dashboard');
  const [url, setUrl] = useState('https://example.com');
  const btn = 'px-3 py-1.5 rounded-lg border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-40';
  const primary = 'px-3 py-1.5 rounded-lg bg-[#38BDF8]/15 border border-[#38BDF8]/40 text-[11px] text-[#38BDF8] font-semibold disabled:opacity-40';

  return (
    <div className="space-y-4 font-mono">
      <WorkspaceCard
        title="Device controls"
        subtitle="Clipboard, notify, volume, torch, TTS, open URL"
        actions={
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('clipboard', {})}>
              Get clipboard
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('clipboard_set', { text })}>
              Set clipboard
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('notify_send', { title: 'Alert', message: text })}>
              Notify
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('tts_speak', { text })}>
              Speak
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('vibrate', { duration_ms: 400 })}>
              Vibrate
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('flashlight', { enabled: true })}>
              Torch on
            </button>
            <button type="button" disabled={disabled || busy} className={btn} onClick={() => void run('flashlight', { enabled: false })}>
              Torch off
            </button>
            <button type="button" disabled={disabled || busy} className={primary} onClick={() => void run('open_url', { url })}>
              Open URL
            </button>
          </div>
        }
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 mb-3">
          <input value={text} onChange={(e) => setText(e.target.value)} className="px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]" placeholder="Text" />
          <input value={url} onChange={(e) => setUrl(e.target.value)} className="px-3 py-2 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-sm text-[#F1F5F9]" placeholder="URL" />
        </div>
        {error && <div className="mb-3 text-[11px] text-[#F43F5E]">{error}</div>}
        <ResultList results={results} />
      </WorkspaceCard>
    </div>
  );
}

function ResultList({ results }: { results: any[] }) {
  if (!results.length) return <div className="text-[11px] text-[#64748B] py-8 text-center">No control results yet.</div>;
  return (
    <div className="space-y-3">
      {results.map((r: any, i: number) => (
        <div key={r.seq ?? i} className="rounded-lg border border-[#1E293B] overflow-hidden">
          <div className="px-2 py-1 text-[10px] text-[#64748B] flex justify-between">
            <span>{r.capability}</span>
            <span>{r.timestamp ? new Date(r.timestamp).toLocaleTimeString() : ''}</span>
          </div>
          <div className="p-2"><CommandResultView result={r.result ?? r} /></div>
        </div>
      ))}
    </div>
  );
}
