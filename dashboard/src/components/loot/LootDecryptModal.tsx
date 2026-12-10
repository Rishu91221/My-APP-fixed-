import { Modal } from '@/components/layout/Modal';
import type { LootArtifact } from '@/types/audit';

export interface LootDecryptModalProps {
  artifact: LootArtifact | null;
  content: string | null;
  loading?: boolean;
  onClose: () => void;
}

export function LootDecryptModal({
  artifact,
  content,
  loading = false,
  onClose,
}: LootDecryptModalProps) {
  if (!artifact) return null;

  return (
    <Modal
      open={Boolean(artifact)}
      onClose={onClose}
      title={`Decrypted Artifact — ${artifact.filename || artifact.id}`}
      subtitle={`Kind: ${artifact.kind || 'artifact'} • Source Device: ${artifact.device_id}`}
      maxWidthClass="max-w-2xl"
    >
      <pre className="p-3.5 rounded-lg bg-[#0B0F17] border border-[#1E293B] text-[11px] text-[#F1F5F9] overflow-x-auto max-h-96 whitespace-pre-wrap break-all font-mono">
        {loading ? 'Decrypting artifact envelope...' : content ?? ''}
      </pre>
    </Modal>
  );
}
