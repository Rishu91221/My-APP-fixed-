import { useEffect, useRef, useState } from 'react';
import { Download, FileLock2, KeyRound, RefreshCw, X, Check, Trash2 } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';
import { useDecryptLoot, useLootArtifacts } from '@/hooks/useLootVault';
import { lootApi } from '@/services/lootApi';
import { useToast } from '@/hooks/useToast';
import { formatBytes, formatRelativeTime } from '@/lib/formatters';
import type { LootArtifact } from '@/types/audit';
import { LootMediaViewer } from '@/components/loot/LootMediaViewer';

const LARGE_ARTIFACT_PREVIEW_THRESHOLD_BYTES = 8 * 1024 * 1024;

export function LootVaultPage() {
  const { data: artifacts = [], isLoading, refetch } = useLootArtifacts();
  const decryptMutation = useDecryptLoot();
  const { pushToast } = useToast();

  const [selectedArtifact, setSelectedArtifact] = useState<LootArtifact | null>(null);
  const [decryptedB64, setDecryptedB64] = useState<string | null>(null);
  const [decryptingId, setDecryptingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const requestSeqRef = useRef(0);

  const closeModal = () => {
    requestSeqRef.current += 1;
    setSelectedArtifact(null);
    setDecryptedB64(null);
    setDecryptingId(null);
  };

  useEffect(() => {
    if (!selectedArtifact) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeModal();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedArtifact]);

  const handleDecrypt = async (artifact: LootArtifact) => {
    const seq = ++requestSeqRef.current;
    setSelectedArtifact(artifact);
    setDecryptedB64(null);
    setDecryptingId(artifact.id);
    try {
      const res = await decryptMutation.mutateAsync(artifact.id);
      if (requestSeqRef.current !== seq) return;
      const b64 = res?.data_b64 ?? res?.content_b64 ?? res?.plaintext ?? null;
      if (b64) setDecryptedB64(b64);
      else pushToast('error', 'No payload returned from decrypt endpoint');
    } catch {
      if (requestSeqRef.current !== seq) return;
      pushToast('error', 'Failed to decrypt artifact');
    } finally {
      if (requestSeqRef.current === seq) setDecryptingId(null);
    }
  };

  const handleDownload = async (artifact: LootArtifact) => {
    if (downloadingId === artifact.id) return;
    setDownloadingId(artifact.id);
    try {
      const blob = await lootApi.download(artifact.id);
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = artifact.filename || `loot-${artifact.id}.bin`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => window.URL.revokeObjectURL(url), 1000);
      pushToast('success', `Downloaded ${artifact.filename || artifact.id}`);
    } catch {
      pushToast('error', 'Failed to download artifact');
    } finally {
      setDownloadingId((prev) => (prev === artifact.id ? null : prev));
    }
  };

  const handleKeep = async (artifact: LootArtifact) => {
    setActingId(artifact.id);
    try {
      await lootApi.keep(artifact.id);
      pushToast('success', 'Artifact kept');
      await refetch();
    } catch {
      pushToast('error', 'Failed to keep artifact');
    } finally {
      setActingId(null);
    }
  };

  const handleDiscard = async (artifact: LootArtifact) => {
    if (!window.confirm('Discard this capture? It will be permanently deleted.')) return;
    setActingId(artifact.id);
    try {
      await lootApi.discard(artifact.id);
      pushToast('success', 'Artifact discarded');
      if (selectedArtifact?.id === artifact.id) closeModal();
      await refetch();
    } catch {
      pushToast('error', 'Failed to discard artifact');
    } finally {
      setActingId(null);
    }
  };

  const isSelectedDecrypting = selectedArtifact !== null && decryptingId === selectedArtifact.id;
  const isLargeSelected =
    typeof selectedArtifact?.size_bytes === 'number' &&
    selectedArtifact.size_bytes > LARGE_ARTIFACT_PREVIEW_THRESHOLD_BYTES;

  return (
    <div className="space-y-6 font-mono">
      <PageHeader
        title="ENCRYPTED LOOT VAULT"
        subtitle={`${artifacts.length} envelope-encrypted exfiltration artifacts available`}
        actions={
          <button
            type="button"
            onClick={() => void refetch()}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#131B2A] hover:bg-[#1A253A] border border-[#1E293B] text-xs text-[#F1F5F9]"
          >
            <RefreshCw className="w-3.5 h-3.5 text-[#38BDF8]" />
            <span>Refresh Vault</span>
          </button>
        }
      />

      <div className="rounded-xl bg-[#131B2A] border border-[#1E293B] overflow-x-auto">
        <table className="w-full text-left border-collapse text-xs">
          <thead>
            <tr className="border-b border-[#1E293B] bg-[#0B0F17]/70 text-[10px] uppercase text-[#94A3B8]">
              <th className="py-3 px-4">Artifact</th>
              <th className="py-3 px-4">Kind</th>
              <th className="py-3 px-4">Endpoint</th>
              <th className="py-3 px-4">Size</th>
              <th className="py-3 px-4">Captured</th>
              <th className="py-3 px-4 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#1E293B]">
            {isLoading && (
              <tr><td colSpan={6} className="py-10 text-center text-[#94A3B8]">Loading encrypted vault index...</td></tr>
            )}
            {!isLoading && artifacts.length === 0 && (
              <tr><td colSpan={6} className="py-10 text-center text-[#64748B]">No encrypted artifacts stored in vault.</td></tr>
            )}
            {artifacts.map((art) => {
              const isRowDecrypting = decryptingId === art.id;
              const isRowDownloading = downloadingId === art.id;
              const isRowActing = actingId === art.id;
              return (
                <tr key={art.id} className="hover:bg-[#1A253A]/60">
                  <td className="py-3 px-4">
                    <div className="flex items-center gap-2 font-semibold text-[#F1F5F9]">
                      <FileLock2 className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" />
                      <span>{art.filename || art.id}</span>
                    </div>
                    <div className="text-[10px] text-[#64748B]">{art.id}</div>
                  </td>
                  <td className="py-3 px-4 uppercase text-[#38BDF8]">{art.kind || 'artifact'}</td>
                  <td className="py-3 px-4 text-[#94A3B8]">{art.device_id.slice(0, 12)}</td>
                  <td className="py-3 px-4 text-[#94A3B8]">
                    {typeof art.size_bytes === 'number' ? formatBytes(art.size_bytes) : '—'}
                  </td>
                  <td className="py-3 px-4 text-[#94A3B8]">
                    {art.created_at ? formatRelativeTime(art.created_at) : '—'}
                  </td>
                  <td className="py-3 px-4 text-right space-x-2">
                    <button
                      type="button"
                      disabled={isRowDecrypting}
                      onClick={() => void handleDecrypt(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#22C55E]/10 hover:bg-[#22C55E]/20 border border-[#22C55E]/35 text-[11px] text-[#22C55E] disabled:opacity-50"
                    >
                      <KeyRound className="w-3 h-3" />
                      <span>{isRowDecrypting ? 'Decrypting...' : 'View'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRowDownloading}
                      onClick={() => void handleDownload(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#0B0F17] hover:bg-[#1E293B] border border-[#1E293B] text-[11px] text-[#F1F5F9] disabled:opacity-50"
                    >
                      <Download className="w-3 h-3" />
                      <span>{isRowDownloading ? 'Saving...' : 'Download'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRowActing}
                      onClick={() => void handleKeep(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/35 text-[11px] text-[#38BDF8] disabled:opacity-50"
                    >
                      <Check className="w-3 h-3" />
                      <span>Keep</span>
                    </button>
                    <button
                      type="button"
                      disabled={isRowActing}
                      onClick={() => void handleDiscard(art)}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/35 text-[11px] text-[#F43F5E] disabled:opacity-50"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Discard</span>
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {selectedArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4" onClick={closeModal}>
          <div
            className="w-full max-w-3xl max-h-[90vh] bg-[#131B2A] rounded-xl border border-[#1E293B] shadow-2xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between p-4 border-b border-[#1E293B] shrink-0">
              <div>
                <h2 className="text-sm font-bold text-[#F1F5F9]">
                  Artifact Preview: {selectedArtifact.filename || selectedArtifact.id}
                </h2>
                <p className="text-[10px] text-[#94A3B8]">
                  Type: {selectedArtifact.kind || 'unknown'} • Device: {selectedArtifact.device_id.slice(0, 8)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={actingId === selectedArtifact.id}
                  onClick={() => void handleKeep(selectedArtifact)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-xs text-[#38BDF8] disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Keep</span>
                </button>
                <button
                  type="button"
                  disabled={actingId === selectedArtifact.id}
                  onClick={() => void handleDiscard(selectedArtifact)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F43F5E]/10 hover:bg-[#F43F5E]/20 border border-[#F43F5E]/40 text-xs text-[#F43F5E] disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Discard</span>
                </button>
                <button
                  type="button"
                  disabled={downloadingId === selectedArtifact.id}
                  onClick={() => void handleDownload(selectedArtifact)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#38BDF8]/10 hover:bg-[#38BDF8]/20 border border-[#38BDF8]/40 text-xs text-[#38BDF8] disabled:opacity-50"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{downloadingId === selectedArtifact.id ? 'Downloading...' : 'Download Full'}</span>
                </button>
                <button
                  type="button"
                  onClick={closeModal}
                  aria-label="Close preview"
                  className="p-1.5 rounded-lg hover:bg-[#1E293B] text-[#94A3B8] hover:text-[#F1F5F9]"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-4 overflow-y-auto">
              {isSelectedDecrypting ? (
                <div className="text-center text-[#38BDF8] py-10 animate-pulse">
                  Decrypting artifact from envelope...
                </div>
              ) : decryptedB64 ? (
                <div className="space-y-4">
                  <LootMediaViewer
                    dataB64={decryptedB64}
                    mimeType={selectedArtifact.mime_type}
                    filename={selectedArtifact.filename}
                    kind={selectedArtifact.kind}
                  />
                  {isLargeSelected && (
                    <div className="p-3 bg-[#F59E0B]/10 border border-[#F59E0B]/40 rounded-lg text-xs text-[#F59E0B]">
                      Note: This is a partial preview because the file is large. Click &quot;Download Full&quot; to retrieve the complete artifact.
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center text-[#F43F5E] py-10">Failed to load or decrypt payload.</div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
