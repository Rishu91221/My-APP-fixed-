import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  Package,
  Play,
  RefreshCw,
  Shield,
  Terminal,
} from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { apkApi, type ApkBuildJob, type ApkBuildRequest } from '@/services/apkApi';

interface BuildProgressInfo {
  percent: number;
  stage: string;
}

function computeBuildProgress(job: ApkBuildJob): BuildProgressInfo {
  if (job.state === 'succeeded') {
    return { percent: 100, stage: 'Completed & ready' };
  }
  if (job.state === 'failed') {
    const hasLog = job.log_tail.trim().length > 0;
    return {
      percent: hasLog ? 100 : 15,
      stage: 'Build failed',
    };
  }
  if (job.state === 'queued') {
    return { percent: 8, stage: 'Queued on host' };
  }

  const log = job.log_tail || '';
  if (log.includes('Verifying APK signature') || log.includes('Built:')) {
    return { percent: 90, stage: 'Verifying signature & packaging' };
  }
  if (
    log.includes('Signing with apksigner') ||
    log.includes('zipalign') ||
    log.includes('apksigner sign')
  ) {
    return { percent: 72, stage: 'Aligning & signing APK' };
  }
  if (
    log.includes('assembleDebug') ||
    log.includes('assembleRelease') ||
    log.includes('Building agent APK')
  ) {
    return { percent: 45, stage: 'Compiling & assembling with Gradle' };
  }
  return { percent: 20, stage: 'Initializing build environment' };
}

function stateBadge(state: string) {
  const map: Record<string, string> = {
    queued: 'bg-[#94A3B8]/15 text-[#94A3B8] border-[#94A3B8]/40',
    running: 'bg-[#38BDF8]/15 text-[#38BDF8] border-[#38BDF8]/40',
    succeeded: 'bg-[#22C55E]/15 text-[#22C55E] border-[#22C55E]/40',
    failed: 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/40',
  };
  const cls = map[state] ?? map.queued;
  return (
    <span className={`inline-flex px-2 py-0.5 rounded text-[10px] font-semibold uppercase border ${cls}`}>
      {state}
    </span>
  );
}

function progressBarColor(state: ApkBuildJob['state']) {
  switch (state) {
    case 'succeeded':
      return 'bg-[#22C55E]';
    case 'failed':
      return 'bg-[#F43F5E]';
    case 'running':
      return 'bg-[#38BDF8]';
    default:
      return 'bg-[#94A3B8]';
  }
}

export function ApkBuilderPage() {
  const defaultServer =
    typeof window !== 'undefined'
      ? `${window.location.protocol}//${window.location.hostname}${window.location.port && window.location.port !== '5173' && window.location.port !== '4173' ? `:${window.location.port}` : ''}`
      : '';

  const [serverUrl, setServerUrl] = useState(defaultServer || 'https://');
  const [appName, setAppName] = useState('System Service');
  const [applicationId, setApplicationId] = useState('com.platform.agent');
  const [certSha, setCertSha] = useState('');
  const [versionName, setVersionName] = useState('1.0.0');
  const [versionCode, setVersionCode] = useState(1);
  const [buildType, setBuildType] = useState<'debug' | 'release'>('debug');
  const [builds, setBuilds] = useState<ApkBuildJob[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const logContainerRef = useRef<HTMLPreElement | null>(null);

  const selected = useMemo(
    () => builds.find((b) => b.id === selectedId) ?? builds[0] ?? null,
    [builds, selectedId]
  );

  const hasActiveBuilds = useMemo(
    () => builds.some((b) => b.state === 'queued' || b.state === 'running'),
    [builds]
  );

  const refresh = async () => {
    try {
      const list = await apkApi.list();
      setBuilds(list);
      if (selectedId && !list.some((b) => b.id === selectedId) && list[0]) {
        setSelectedId(list[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load builds');
    }
  };

  useEffect(() => {
    void refresh();
  }, []);

  useEffect(() => {
    const intervalMs = hasActiveBuilds ? 1000 : 5000;
    const t = window.setInterval(() => {
      void refresh();
    }, intervalMs);
    return () => window.clearInterval(t);
  }, [hasActiveBuilds, selectedId]);

  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [selected?.id, selected?.log_tail]);

  const startBuild = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const payload: ApkBuildRequest = {
        server_url: serverUrl.trim().replace(/\/$/, ''),
        app_name: appName.trim() || 'System Service',
        application_id: applicationId.trim() || undefined,
        cert_sha256: certSha.trim() || undefined,
        version_name: versionName.trim() || '1.0.0',
        version_code: versionCode || 1,
        build_type: buildType,
      };
      const job = await apkApi.start(payload);
      setSelectedId(job.id);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to start build');
    } finally {
      setBusy(false);
    }
  };

  const download = async (id: string, type?: string) => {
    setError(null);
    try {
      const blob = await apkApi.downloadBlob(id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `agent-${id.slice(0, 8)}-${type || 'apk'}.apk`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const selectedProgress = selected ? computeBuildProgress(selected) : null;

  return (
    <div className="space-y-5 font-mono">
      <PageHeader
        title="APK BUILDER"
        subtitle="Bake server URL, app id, and cert pin into a fresh agent APK from the current Android tree"
        actions={
          <button
            type="button"
            onClick={() => void refresh()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] border border-[#1E293B] text-xs text-[#F1F5F9] hover:border-[#38BDF8]/40"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#38BDF8] ${hasActiveBuilds ? 'animate-spin' : ''}`} />
            {hasActiveBuilds ? 'Live (1s)' : 'Refresh'}
          </button>
        }
      />

      {error && (
        <div className="p-3 rounded-lg border border-[#F43F5E]/40 bg-[#F43F5E]/10 text-xs text-[#F43F5E]">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Build form */}
        <form
          onSubmit={startBuild}
          className="xl:col-span-5 p-5 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3 text-xs"
        >
          <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-2">
            <Package className="w-4 h-4 text-[#38BDF8]" />
            New build
          </h2>

          <div>
            <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">Server URL *</label>
            <input
              required
              value={serverUrl}
              onChange={(e) => setServerUrl(e.target.value)}
              placeholder="https://c2.example.com"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] focus:border-[#38BDF8] focus:outline-none text-[#F1F5F9]"
            />
            <p className="mt-1 text-[10px] text-[#64748B]">
              Baked into the APK as the default C2 endpoint (overridable by QR provision).
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">App label</label>
              <input
                value={appName}
                onChange={(e) => setAppName(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">Build type</label>
              <select
                value={buildType}
                onChange={(e) => setBuildType(e.target.value as 'debug' | 'release')}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              >
                <option value="debug">debug</option>
                <option value="release">release</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">Application ID</label>
            <input
              value={applicationId}
              onChange={(e) => setApplicationId(e.target.value)}
              placeholder="com.platform.agent"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">Version name</label>
              <input
                value={versionName}
                onChange={(e) => setVersionName(e.target.value)}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
            <div>
              <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase">Version code</label>
              <input
                type="number"
                min={1}
                value={versionCode}
                onChange={(e) => setVersionCode(Number(e.target.value) || 1)}
                className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
              />
            </div>
          </div>

          <div>
            <label className="block text-[10px] text-[#94A3B8] mb-1 uppercase flex items-center gap-1">
              <Shield className="w-3 h-3" /> TLS cert SHA-256 pin (optional)
            </label>
            <input
              value={certSha}
              onChange={(e) => setCertSha(e.target.value.replace(/[^0-9a-fA-F]/g, ''))}
              placeholder="hex, no colons"
              className="w-full px-3 py-2 rounded bg-[#0B0F17] border border-[#1E293B] text-[#F1F5F9]"
            />
          </div>

          <button
            type="submit"
            disabled={busy || !serverUrl.trim()}
            className="w-full flex items-center justify-center gap-2 py-2.5 rounded-lg bg-[#38BDF8] hover:bg-[#0EA5E9] disabled:opacity-50 text-[#0B0F17] font-bold"
          >
            <Play className="w-3.5 h-3.5" />
            {busy ? 'Starting…' : 'Build APK'}
          </button>

          <p className="text-[10px] text-[#64748B] leading-relaxed">
            Builds run on the API host using the Android project tree (
            <code className="text-[#94A3B8]">ANDROID_PROJECT_ROOT</code>). Requires JDK 17 + Android SDK.
            <span className="block mt-1 text-[#94A3B8]">
              Release signing uses host secrets only:{' '}
              <code>APK_KEYSTORE</code>, <code>APK_KEY_ALIAS</code>, <code>APK_STORE_PASS</code>
              (optional <code>STORE_TYPE=PKCS11</code>). Passwords never leave the API host and are not shown in this UI.
            </span>
          </p>
        </form>

        {/* History + live progress + log */}
        <div className="xl:col-span-7 space-y-4">
          <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9]">Build history</h2>
            <div className="space-y-2 max-h-56 overflow-y-auto">
              {builds.length === 0 && (
                <div className="text-[11px] text-[#64748B] py-4 text-center">No builds yet.</div>
              )}
              {builds.map((b) => {
                const p = computeBuildProgress(b);
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedId(b.id)}
                    className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                      selected?.id === b.id
                        ? 'border-[#38BDF8]/40 bg-[#38BDF8]/5'
                        : 'border-[#1E293B] bg-[#0B0F17] hover:border-[#334155]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[#F1F5F9] truncate">
                        {b.request.application_id || 'com.platform.agent'} · v{b.request.version_name} ({b.request.build_type || 'debug'})
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[10px] text-[#94A3B8]">{p.percent}%</span>
                        {stateBadge(b.state)}
                      </div>
                    </div>
                    <div className="w-full h-1.5 rounded-full bg-[#1E293B] overflow-hidden mt-2">
                      <div
                        className={`h-full transition-all duration-300 ${progressBarColor(b.state)}`}
                        style={{ width: `${p.percent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 text-[10px] text-[#64748B] mt-1">
                      <span className="truncate">{p.stage}</span>
                      <span className="shrink-0">{new Date(b.created_at).toLocaleString()}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {selected && selectedProgress && (
            <div className="p-4 rounded-xl bg-[#131B2A] border border-[#1E293B] space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-[#F1F5F9] flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-[#38BDF8]" />
                  Build {selected.id.slice(0, 8)}… {stateBadge(selected.state)}
                </h2>
                {selected.state === 'succeeded' && (
                  <button
                    type="button"
                    onClick={() => void download(selected.id, selected.request.build_type)}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#22C55E]/15 border border-[#22C55E]/40 text-xs text-[#22C55E] font-semibold"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download {selected.signed ? 'signed' : ''} APK
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="text-[#94A3B8]">{selectedProgress.stage}</span>
                  <span className="text-[#F1F5F9] font-semibold">{selectedProgress.percent}%</span>
                </div>
                <div className="w-full h-2.5 rounded-full bg-[#0B0F17] border border-[#1E293B] overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${progressBarColor(selected.state)}`}
                    style={{ width: `${selectedProgress.percent}%` }}
                  />
                </div>
              </div>

              {selected.error && (
                <div className="text-[11px] text-[#F43F5E] border border-[#F43F5E]/30 rounded p-2 bg-[#F43F5E]/5">
                  {selected.error}
                </div>
              )}
              <div className="flex flex-wrap gap-3 text-[10px] text-[#94A3B8]">
                <span>
                  Signature:{' '}
                  <span className={selected.signed ? 'text-[#22C55E]' : 'text-[#F59E0B]'}>
                    {selected.signed ? `signed (${selected.signer || 'ok'})` : 'unsigned / pending'}
                  </span>
                </span>
                {selected.apk_sha256 && (
                  <span>
                    SHA-256: <span className="text-[#F1F5F9] break-all">{selected.apk_sha256}</span>
                  </span>
                )}
              </div>

              <pre
                ref={logContainerRef}
                className="text-[10px] text-[#E2E8F0] whitespace-pre-wrap break-all max-h-72 overflow-y-auto bg-[#0B0F17] p-3 rounded border border-[#1E293B]"
              >
                {selected.log_tail || 'Waiting for build output…'}
              </pre>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
