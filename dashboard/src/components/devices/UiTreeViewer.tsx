import { useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, MousePointer2, Square } from 'lucide-react';

type Bounds = { l?: number; t?: number; r?: number; b?: number; w?: number; h?: number };

export type UiNode = {
  depth?: number;
  class?: string;
  text?: string;
  desc?: string;
  viewId?: string;
  pkg?: string;
  clickable?: boolean;
  longClickable?: boolean;
  editable?: boolean;
  focusable?: boolean;
  focused?: boolean;
  scrollable?: boolean;
  checked?: boolean;
  enabled?: boolean;
  selected?: boolean;
  password?: boolean;
  visible?: boolean;
  bounds?: Bounds;
  children?: UiNode[];
};

type Props = {
  tree: UiNode | null | undefined;
  nodeCount?: number;
  onPickNode?: (node: UiNode) => void;
};

function nodeLabel(n: UiNode): string {
  const parts: string[] = [];
  const cls = (n.class || '').split('.').pop() || 'Node';
  parts.push(cls);
  if (n.text) parts.push(`"${n.text.slice(0, 48)}${n.text.length > 48 ? '…' : ''}"`);
  else if (n.desc) parts.push(`[${n.desc.slice(0, 40)}]`);
  if (n.viewId) parts.push(`#${n.viewId.split('/').pop()}`);
  return parts.join(' ');
}

function NodeRow({
  node,
  depth,
  onPick,
}: {
  node: UiNode;
  depth: number;
  onPick?: (n: UiNode) => void;
}) {
  const [open, setOpen] = useState(depth < 2);
  const hasChildren = Array.isArray(node.children) && node.children.length > 0;
  const flags: string[] = [];
  if (node.clickable) flags.push('click');
  if (node.editable) flags.push('edit');
  if (node.focused) flags.push('focus');
  if (node.scrollable) flags.push('scroll');
  if (node.password) flags.push('pwd');
  if (node.visible === false) flags.push('hidden');

  return (
    <div className="select-none">
      <div
        className="flex items-start gap-1 py-0.5 px-1 rounded hover:bg-[#1E293B]/80 cursor-pointer group"
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => onPick?.(node)}
      >
        <button
          type="button"
          className="mt-0.5 text-[#64748B] shrink-0 w-3.5"
          onClick={(e) => {
            e.stopPropagation();
            if (hasChildren) setOpen((v) => !v);
          }}
        >
          {hasChildren ? (
            open ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />
          ) : (
            <span className="inline-block w-3.5" />
          )}
        </button>
        <div className="min-w-0 flex-1">
          <div className="text-[11px] text-[#E2E8F0] truncate font-medium">{nodeLabel(node)}</div>
          <div className="flex flex-wrap gap-1 mt-0.5">
            {flags.map((f) => (
              <span
                key={f}
                className="text-[9px] px-1 rounded bg-[#0B0F17] border border-[#334155] text-[#94A3B8]"
              >
                {f}
              </span>
            ))}
            {node.bounds && (
              <span className="text-[9px] text-[#64748B]">
                [{node.bounds.l},{node.bounds.t}-{node.bounds.r},{node.bounds.b}]
              </span>
            )}
          </div>
        </div>
        {node.clickable && (
          <MousePointer2 className="w-3 h-3 text-[#38BDF8] opacity-0 group-hover:opacity-100 shrink-0 mt-1" />
        )}
      </div>
      {hasChildren && open && (
        <div>
          {node.children!.map((c, i) => (
            <NodeRow key={i} node={c} depth={depth + 1} onPick={onPick} />
          ))}
        </div>
      )}
    </div>
  );
}

/** Screen bounds overlay from collected nodes (approximate visual map). */
function BoundsCanvas({ nodes }: { nodes: UiNode[] }) {
  const flat = useMemo(() => {
    const out: UiNode[] = [];
    const walk = (n: UiNode) => {
      if (n.bounds && typeof n.bounds.l === 'number') out.push(n);
      n.children?.forEach(walk);
    };
    nodes.forEach(walk);
    return out;
  }, [nodes]);

  const maxR = Math.max(360, ...flat.map((n) => n.bounds?.r ?? 0));
  const maxB = Math.max(640, ...flat.map((n) => n.bounds?.b ?? 0));
  const scale = Math.min(320 / maxR, 480 / maxB);

  if (flat.length === 0) return null;

  return (
    <div className="relative border border-[#1E293B] rounded-lg bg-[#020617] overflow-hidden"
      style={{ width: Math.max(180, maxR * scale), height: Math.max(240, maxB * scale) }}
    >
      {flat.slice(0, 120).map((n, i) => {
        const b = n.bounds!;
        const left = (b.l ?? 0) * scale;
        const top = (b.t ?? 0) * scale;
        const w = Math.max(2, ((b.r ?? 0) - (b.l ?? 0)) * scale);
        const h = Math.max(2, ((b.b ?? 0) - (b.t ?? 0)) * scale);
        return (
          <div
            key={i}
            title={nodeLabel(n)}
            className={`absolute border ${n.clickable ? 'border-[#38BDF8]/70 bg-[#38BDF8]/10' : 'border-[#475569]/50'}`}
            style={{ left, top, width: w, height: h }}
          />
        );
      })}
      <div className="absolute bottom-1 right-1 text-[9px] text-[#64748B] flex items-center gap-1">
        <Square className="w-2.5 h-2.5" /> bounds map
      </div>
    </div>
  );
}

export function UiTreeViewer({ tree, nodeCount, onPickNode }: Props) {
  const [selected, setSelected] = useState<UiNode | null>(null);

  if (!tree) {
    return (
      <div className="text-xs text-[#94A3B8] p-3 border border-[#1E293B] rounded-lg bg-[#0B0F17]">
        No UI tree data.
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 mt-2">
      <div className="border border-[#1E293B] rounded-lg bg-[#0B0F17] max-h-[420px] overflow-auto">
        <div className="sticky top-0 z-10 px-2 py-1.5 text-[10px] uppercase tracking-wide text-[#64748B] bg-[#0B0F17]/95 border-b border-[#1E293B]">
          Accessibility tree{typeof nodeCount === 'number' ? ` · ${nodeCount} nodes` : ''}
        </div>
        <NodeRow
          node={tree}
          depth={0}
          onPick={(n) => {
            setSelected(n);
            onPickNode?.(n);
          }}
        />
      </div>
      <div className="space-y-2">
        <BoundsCanvas nodes={[tree]} />
        {selected && (
          <pre className="text-[10px] text-[#94A3B8] bg-[#0B0F17] border border-[#1E293B] rounded-lg p-2 max-h-40 overflow-auto">
            {JSON.stringify(
              {
                class: selected.class,
                text: selected.text,
                desc: selected.desc,
                viewId: selected.viewId,
                bounds: selected.bounds,
                clickable: selected.clickable,
                editable: selected.editable,
              },
              null,
              2
            )}
          </pre>
        )}
      </div>
    </div>
  );
}

/** Try to pull a ui_tree payload out of a command result envelope. */
export function extractUiTree(result: unknown): { tree: UiNode; nodeCount?: number } | null {
  if (!result || typeof result !== 'object') return null;
  const r = result as Record<string, unknown>;
  const inner =
    r.tree && typeof r.tree === 'object'
      ? r
      : r.result && typeof r.result === 'object'
        ? (r.result as Record<string, unknown>)
        : null;
  if (!inner || typeof inner.tree !== 'object' || !inner.tree) return null;
  return {
    tree: inner.tree as UiNode,
    nodeCount: typeof inner.node_count === 'number' ? inner.node_count : undefined,
  };
}
