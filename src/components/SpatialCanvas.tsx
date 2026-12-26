"use client";

import React, { useRef, useState } from "react";
import { GitBranch, LayoutGrid, Plus, Trash2 } from "lucide-react";
import type { CanvasCardNode } from "@/lib/types";

interface SpatialCanvasProps {
  threadTitle: string;
  nodes: CanvasCardNode[];
  onChangeNodes: (next: CanvasCardNode[]) => void;
  onAskFromNode: (prompt: string) => void;
}

export default function SpatialCanvas({
  threadTitle,
  nodes,
  onChangeNodes,
  onAskFromNode,
}: SpatialCanvasProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const dragOffset = useRef<{ dx: number; dy: number }>({ dx: 0, dy: 0 });
  const [editingId, setEditingId] = useState<string | null>(null);

  const handlePointerDown = (e: React.PointerEvent, node: CanvasCardNode) => {
    if ((e.target as HTMLElement).closest("button, textarea, input")) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    setDraggingId(node.id);
    dragOffset.current = {
      dx: e.clientX - rect.left - node.x,
      dy: e.clientY - rect.top - node.y,
    };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent, nodeId: string) => {
    if (draggingId !== nodeId) return;
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const nx = Math.max(16, Math.min(rect.width - 280, e.clientX - rect.left - dragOffset.current.dx));
    const ny = Math.max(16, Math.min(rect.height - 150, e.clientY - rect.top - dragOffset.current.dy));
    onChangeNodes(nodes.map((n) => (n.id === nodeId ? { ...n, x: Math.round(nx), y: Math.round(ny) } : n)));
  };

  const handlePointerUp = () => {
    setDraggingId(null);
  };

  const addBlankCard = () => {
    const count = nodes.length;
    const col = count % 3;
    const row = Math.floor(count / 3);
    const newNode: CanvasCardNode = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      parentId: nodes[0]?.id || null,
      title: `Idea Card ${count + 1}`,
      body: "Double-click to edit notes, or click Expand with DOOM.",
      tag: "Note",
      x: 40 + col * 310,
      y: 44 + row * 210,
    };
    onChangeNodes([...nodes, newNode]);
  };

  const branchFromCard = (parent: CanvasCardNode) => {
    const child: CanvasCardNode = {
      id: `cn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      parentId: parent.id,
      title: `Branch · ${parent.title.slice(0, 18)}`,
      body: "Explore this direction further or ask DOOM to expand it.",
      tag: "Branch",
      x: Math.min(720, parent.x + 290),
      y: Math.min(440, parent.y + 70),
    };
    onChangeNodes([...nodes, child]);
  };

  const autoArrange = () => {
    const arranged = nodes.map((n, idx) => ({
      ...n,
      x: 36 + (idx % 3) * 310,
      y: 40 + Math.floor(idx / 3) * 205,
    }));
    onChangeNodes(arranged);
  };

  return (
    <div className="enter-canvas flex flex-col h-full w-full">
      {/* Canvas Sub-Toolbar */}
      <div className="px-4 sm:px-6 py-2.5 border-b border-[var(--border-glass)] bg-[var(--bg-glass)] flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2 min-w-0">
          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase tracking-wider bg-[var(--accent-soft)] text-[var(--accent)] border border-[var(--border-strong)]">
            Chat Board
          </span>
          <span className="text-xs sm:text-sm font-semibold truncate text-[var(--text-main)]">
            {threadTitle || "Current Conversation"}
          </span>
          <span className="text-[11px] text-[var(--text-muted)]">
            · {nodes.length} {nodes.length === 1 ? "card" : "cards"} (saved uniquely to this chat)
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={autoArrange}
            className="doom-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--bg-canvas)] border border-[var(--border-glass)] hover:border-[var(--border-strong)] text-xs text-[var(--text-main)]"
          >
            <LayoutGrid className="w-3.5 h-3.5 text-[var(--accent)]" /> Auto-Arrange
          </button>
          <button
            type="button"
            onClick={addBlankCard}
            className="doom-btn inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
          >
            <Plus className="w-3.5 h-3.5" /> Add Card
          </button>
        </div>
      </div>

      {/* Interactive Spatial Board */}
      <div
        ref={boardRef}
        className="relative flex-1 overflow-auto min-h-0"
        style={{
          backgroundImage:
            "radial-gradient(rgba(56, 189, 248, 0.16) 1px, transparent 1px)",
          backgroundSize: "28px 28px",
        }}
      >
        {nodes.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-6 gap-3">
            <div className="w-12 h-12 rounded-2xl bg-[var(--accent-soft)] border border-[var(--border-strong)] flex items-center justify-center text-[var(--accent)]">
              <GitBranch className="w-6 h-6" />
            </div>
            <h3 className="text-lg font-serif font-semibold">Fresh Spatial Canvas for This Chat</h3>
            <p className="text-xs text-[var(--text-muted)] max-w-md">
              Every conversation has its own separate Canvas board. Pin any DOOM reply from Home, or click <strong>Add Card</strong> to map ideas visually.
            </p>
            <button
              type="button"
              onClick={addBlankCard}
              className="doom-btn mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--accent)] text-slate-950 font-semibold text-xs"
            >
              <Plus className="w-4 h-4" /> Create First Card
            </button>
          </div>
        ) : (
          <div className="relative min-w-[980px] min-h-[620px] w-full h-full">
            {/* Glowing Cobalt Connector Lines */}
            <svg className="absolute inset-0 w-full h-full pointer-events-none">
              {nodes.map((node) => {
                if (!node.parentId) return null;
                const parent = nodes.find((p) => p.id === node.parentId);
                if (!parent) return null;
                const x1 = parent.x + 140;
                const y1 = parent.y + 75;
                const x2 = node.x + 140;
                const y2 = node.y + 75;
                const mx = (x1 + x2) / 2;
                return (
                  <path
                    key={`edge_${parent.id}_${node.id}`}
                    d={`M ${x1} ${y1} C ${mx} ${y1}, ${mx} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke="rgba(56, 189, 248, 0.48)"
                    strokeWidth="2"
                    strokeDasharray="6 4"
                  />
                );
              })}
            </svg>

            {/* Draggable Glass Cards */}
            {nodes.map((node) => {
              const isEditing = editingId === node.id;
              return (
                <div
                  key={node.id}
                  onPointerDown={(e) => handlePointerDown(e, node)}
                  onPointerMove={(e) => handlePointerMove(e, node.id)}
                  onPointerUp={handlePointerUp}
                  onDoubleClick={() => setEditingId(node.id)}
                  style={{ left: node.x, top: node.y }}
                  className={`absolute w-[280px] rounded-2xl border p-3.5 bg-[var(--bg-glass-strong)] backdrop-blur-xl shadow-2xl select-none cursor-grab active:cursor-grabbing transition-shadow ${
                    draggingId === node.id
                      ? "border-[var(--accent)] shadow-sky-500/25 z-20"
                      : "border-[var(--border-glass)] hover:border-[var(--border-strong)] z-10"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="px-2 py-0.5 rounded-md text-[10px] font-mono uppercase bg-[var(--accent-soft)] text-[var(--accent)]">
                      {node.tag}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => branchFromCard(node)}
                        title="Branch new connected card"
                        className="p-1 rounded-lg hover:bg-[var(--accent-soft)] text-[var(--text-muted)] hover:text-[var(--accent)]"
                      >
                        <GitBranch className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeNodes(nodes.filter((x) => x.id !== node.id))}
                        title="Remove card"
                        className="p-1 rounded-lg hover:bg-red-500/15 text-[var(--text-muted)] hover:text-red-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {isEditing ? (
                    <div className="space-y-2">
                      <input
                        value={node.title}
                        onChange={(e) =>
                          onChangeNodes(
                            nodes.map((n) => (n.id === node.id ? { ...n, title: e.target.value } : n))
                          )
                        }
                        className="w-full px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs font-semibold focus:outline-none"
                      />
                      <textarea
                        rows={3}
                        value={node.body}
                        onChange={(e) =>
                          onChangeNodes(
                            nodes.map((n) => (n.id === node.id ? { ...n, body: e.target.value } : n))
                          )
                        }
                        className="w-full px-2 py-1 rounded-lg bg-[var(--bg-canvas)] border border-[var(--border-strong)] text-xs focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--accent)] text-slate-950 font-semibold text-[11px]"
                      >
                        Done
                      </button>
                    </div>
                  ) : (
                    <>
                      <h4 className="text-sm font-semibold text-[var(--text-main)] mb-1 line-clamp-2">
                        {node.title}
                      </h4>
                      <p className="text-xs text-[var(--text-muted)] leading-relaxed line-clamp-4 whitespace-pre-wrap">
                        {node.body}
                      </p>
                      <div className="mt-3 pt-2 border-t border-[var(--border-glass)] flex items-center justify-between text-[11px]">
                        <button
                          type="button"
                          onClick={() => setEditingId(node.id)}
                          className="text-[var(--text-muted)] hover:text-[var(--text-main)]"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onAskFromNode(
                              `Expand on this idea from our canvas card "${node.title}": ${node.body}`
                            )
                          }
                          className="text-[var(--accent)] hover:underline font-medium"
                        >
                          Expand with DOOM →
                        </button>
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
