import { searchKey } from '@/features/ui/searchEngine';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  useStore,
  Panel,
  type Position,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection,
  type Edge,
  type Node,
  type NodeChange,
  type EdgeChange,
  type OnNodeDrag,
  type Viewport,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  CheckCircle2,
  ClipboardPaste,
  Copy,
  CopyPlus,
  GitFork,
  Maximize2,
  Minus,
  Map as MapIcon,
  Scan,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { NODE_COLOR_LIST } from '@/features/theme/themeConfig';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { useSettingsStore } from '@/features/settings/useSettingsStore';
import { useUIStore } from '@/features/ui/useUIStore';
import { RoadmapNode } from './RoadmapNode';
import { DependencyEdge } from './DependencyEdge';
import { useInspectorStore } from './useInspectorStore';
import { NodeInspector } from './NodeInspector';

import {
  simplifiedEdges,
  validateEdgeAddition,
  focusDependencies,
  type FocusMode,
} from '@/features/dependencies/dependencyEngine';
import { routeGraph, type Routing } from './routingEngine';
import { ROADMAP_NODE_HEIGHT, ROADMAP_NODE_WIDTH } from './layoutEngine';
import { useGraphViewStore } from './useGraphViewStore';

const NODE_TYPES = { roadmapNode: RoadmapNode };
const EDGE_TYPES = { dependencyEdge: DependencyEdge };

interface ContextMenuState {
  kind: 'pane' | 'node' | 'edge';
  clientX: number;
  clientY: number;
  flowPos?: { x: number; y: number };
  targetId?: string;
}

function ZoomDock() {
  const zoom = useStore((s) => Math.round(s.transform[2] * 100));
  const flow = useReactFlow();
  const minimap = useSettingsStore((s) => s.settings.showMinimap);
  const update = useSettingsStore((s) => s.updateSettings);
  const duration = useSettingsStore((s) => s.settings.reduceMotion) ? 0 : 150;
  return (
    <Panel position="bottom-left" className="ef-dock text-sm" aria-label="Thu phóng">
      <button
        className="ef-tool"
        title="Thu nhỏ"
        aria-label="Thu nhỏ"
        disabled={zoom <= 22}
        onClick={() => void flow.zoomOut({ duration })}
      >
        <Minus size={17} />
      </button>
      <button
        className="ef-tool tabular-nums w-[56px]"
        title="Trở về 100%"
        onClick={() => void flow.zoomTo(1, { duration })}
      >
        {zoom}%
      </button>
      <button
        className="ef-tool"
        title="Phóng to"
        aria-label="Phóng to"
        disabled={zoom >= 220}
        onClick={() => void flow.zoomIn({ duration })}
      >
        <Plus size={17} />
      </button>
      <span className="ef-divider" />
      <button
        className="ef-tool"
        title="Vừa khung"
        aria-label="Vừa khung"
        onClick={() => void flow.fitView({ padding: 0.16, duration })}
      >
        <Scan size={17} />
        <span className="ef-fit-label">Vừa khung</span>
      </button>
      <button
        className="ef-tool"
        title="Bản đồ nhỏ"
        aria-label="Bản đồ nhỏ"
        aria-pressed={minimap}
        onClick={() => update({ showMinimap: !minimap })}
      >
        <MapIcon size={17} />
      </button>
    </Panel>
  );
}

const RoadmapCanvasInner: React.FC = () => {
  const reactFlow = useReactFlow();

  const activeProject = useWorkspaceStore((s) => s.activeProject);
  const nodeIds = useWorkspaceStore((s) => s.nodeIds);
  const nodesById = useWorkspaceStore((s) => s.nodesById);
  const edges = useWorkspaceStore((s) => s.edges);
  const hasClipboard = useWorkspaceStore((s) =>
    Boolean(s.clipboard && s.clipboard.nodes.length > 0)
  );

  const createNode = useWorkspaceStore((s) => s.createNode);
  const updateNode = useWorkspaceStore((s) => s.updateNode);
  const setNodePositionLive = useWorkspaceStore((s) => s.setNodePositionLive);
  const commitNodePositionsDrag = useWorkspaceStore((s) => s.commitNodePositionsDrag);
  const duplicateNodes = useWorkspaceStore((s) => s.duplicateNodes);
  const deleteElements = useWorkspaceStore((s) => s.deleteElements);
  const copyNodesToClipboard = useWorkspaceStore((s) => s.copyNodesToClipboard);
  const pasteNodesFromClipboard = useWorkspaceStore((s) => s.pasteNodesFromClipboard);
  const applyAutoLayout = useWorkspaceStore((s) => s.applyAutoLayout);
  const addDependencyEdge = useWorkspaceStore((s) => s.addDependencyEdge);
  const removeDependencyEdge = useWorkspaceStore((s) => s.removeDependencyEdge);
  const updateViewport = useWorkspaceStore((s) => s.updateViewport);

  const selectedNodeId = useInspectorStore((s) => s.selectedNodeId);
  const selectNode = useInspectorStore((s) => s.selectNode);

  const canvasGrid = useSettingsStore((s) => s.settings.canvasGrid);
  const showMinimap = useSettingsStore((s) => s.settings.showMinimap);

  const fitViewCounter = useUIStore((s) => s.fitViewCounter);
  const canvasSearchOpen = useUIStore((s) => s.canvasSearchOpen);
  const canvasSearchQuery = useUIStore((s) => s.canvasSearchQuery);
  const setCanvasSearchOpen = useUIStore((s) => s.setCanvasSearchOpen);
  const setCanvasSearchQuery = useUIStore((s) => s.setCanvasSearchQuery);
  const setCreateProjectModalOpen = useUIStore((s) => s.setCreateProjectModalOpen);
  const setAiImportModalOpen = useUIStore((s) => s.setAiImportModalOpen);
  const pushToast = useUIStore((s) => s.pushToast);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [measuredById, setMeasuredById] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [selectedEdgeIds, setSelectedEdgeIds] = useState<string[]>([]);
  const [contextMenu, setContextMenu] = useState<ContextMenuState | null>(null);
  const dragOriginsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const lastRestoredProjectIdRef = useRef<string | null>(null);

  // Restore remembered per-project viewport when switching projects
  useEffect(() => {
    if (!activeProject) return;
    if (lastRestoredProjectIdRef.current !== activeProject.id) {
      lastRestoredProjectIdRef.current = activeProject.id;
      const vp = activeProject.viewport;
      requestAnimationFrame(() => {
        if (vp && Number.isFinite(vp.zoom) && vp.zoom > 0) {
          void reactFlow.setViewport(vp, { duration: 0 });
        } else {
          void reactFlow.fitView({ padding: 0.16, duration: 0 });
        }
      });
    }
  }, [activeProject, reactFlow]);

  // Respond to Toolbar Zoom to Fit button
  useEffect(() => {
    if (fitViewCounter > 0) {
      void reactFlow.fitView({ padding: 0.16, duration: 160 });
    }
  }, [fitViewCounter, reactFlow]);

  // Close context menu on window click
  useEffect(() => {
    if (!contextMenu) return;
    const close = () => setContextMenu(null);
    window.addEventListener('click', close);
    return () => window.removeEventListener('click', close);
  }, [contextMenu]);

  const [full, setFull] = useState(false);
  const [focus, setFocus] = useState<FocusMode>('neighbors');
  const mode = activeProject?.dependencyMode ?? 'soft';
  const layout = useGraphViewStore((s) => s.layout);
  const metrics = useWorkspaceStore((s) =>
    focus === 'unlocks' ? s.projectProgress.nodeMetrics : null
  );
  const simple = useMemo(() => simplifiedEdges(edges, mode), [edges, mode]);
  const related = useMemo(
    () => focusDependencies(edges, selectedNodeId, focus, metrics ?? new Map()),
    [edges, selectedNodeId, focus, metrics]
  );
  const visible = useMemo(
    () =>
      full
        ? edges
        : focus === 'neighbors' || !selectedNodeId
          ? simple
          : edges.filter((e) => simple.includes(e) || related.links.has(e.id)),
    [full, edges, simple, focus, selectedNodeId, related]
  );
  const prior = useRef<Routing>();
  const portData = useRef(new WeakMap<object, { ports: object }>());
  const routing = useMemo(
    () =>
      routeGraph(
        nodeIds.map((id) => ({
          id,
          ...nodesById[id].position,
          ...(measuredById[id] ?? { width: ROADMAP_NODE_WIDTH, height: ROADMAP_NODE_HEIGHT }),
        })),
        visible,
        layout,
        prior.current
      ),
    [nodeIds, nodesById, measuredById, visible, layout]
  );
  useEffect(() => {
    prior.current = routing;
  }, [routing]);
  useEffect(() => {
    useGraphViewStore.setState({ sizes: measuredById });
  }, [measuredById]);
  useEffect(() => {
    if (!selectedNodeId) setFocus('neighbors');
  }, [selectedNodeId]);
  useEffect(() => {
    setSelectedIds([]);
    setSelectedEdgeIds([]);
    setFocus('neighbors');
  }, [activeProject?.id]);
  useEffect(() => {
    setSelectedEdgeIds((ids) => ids.filter((id) => visible.some((e) => e.id === id)));
  }, [visible]);
  const frameRef = useRef<HTMLDivElement>(null);
  const lastWidth = useRef<number>();
  const previousNode = useRef<string | null>(null);
  useEffect(() => {
    const previous = previousNode.current;
    previousNode.current = selectedNodeId;
    if (previous && previous !== selectedNodeId)
      setSelectedIds((ids) => (ids.includes(previous) ? [] : ids));
    const frame = frameRef.current;
    if (!frame) return;
    // Keep the selected card in view after opening or resizing the inspector.
    const reveal = () => {
      const width = frame.clientWidth;
      if (!width) return;
      const delta = (width - (lastWidth.current ?? width)) / 2;
      lastWidth.current = width;
      const vp = reactFlow.getViewport();
      const node = selectedNodeId ? reactFlow.getNode(selectedNodeId) : null;
      if (!node) {
        if (delta) void reactFlow.setViewport({ ...vp, x: vp.x + delta });
        return;
      }
      const w = node.measured?.width ?? ROADMAP_NODE_WIDTH;
      const h = node.measured?.height ?? ROADMAP_NODE_HEIGHT;
      const zoom = Math.min(
        vp.zoom,
        (frame.clientWidth - 40) / w,
        (frame.clientHeight - 190) / h
      );
      const x =
        Math.max(
          20,
          Math.min(node.position.x * zoom + vp.x + delta, frame.clientWidth - w * zoom - 20)
        ) -
        node.position.x * zoom;
      const y =
        Math.max(
          width < 385 ? 108 : 64,
          Math.min(node.position.y * zoom + vp.y, frame.clientHeight - h * zoom - 76)
        ) -
        node.position.y * zoom;
      if (zoom > 0 && (Math.abs(x - vp.x) > 1 || Math.abs(y - vp.y) > 1 || zoom !== vp.zoom))
        void reactFlow.setViewport({ x, y, zoom });
    };
    const observer = new ResizeObserver(reveal);
    observer.observe(frame);
    reveal();
    const raf = requestAnimationFrame(reveal);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(raf);
    };
  }, [reactFlow, selectedNodeId]);
  const validConnection = useCallback((connection: Connection | Edge) => {
    const s = useWorkspaceStore.getState();
    return validateEdgeAddition(
      Object.values(s.nodesById),
      s.edges,
      connection.source,
      connection.target,
      {
        sourceHandle: connection.sourceHandle ?? null,
        targetHandle: connection.targetHandle ?? null,
      }
    ).valid;
  }, []);

  // Build React Flow nodes cleanly from geometry + selection ONLY (node internals use granular store selectors!)
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const rfNodes: Node[] = useMemo(() => {
    const out: Node[] = [];
    for (const id of nodeIds) {
      const record = nodesById[id];
      if (!record) continue;
      const measured = measuredById[id];
      // Supply bounds in the same frame as new edges. DOM measurement refines these on resize.
      const ports = routing.ports.get(id)!;
      const data = portData.current.get(ports) ?? { ports };
      portData.current.set(ports, data);
      // React Flow applies controlled nodes before edges. Allow the departing edges
      // to resolve their previous ports until useUpdateNodeInternals measures the DOM.
      const oldPorts = prior.current?.ports.get(id);
      const bounds =
        oldPorts && oldPorts !== ports
          ? [...ports, ...oldPorts.filter((old) => !ports.some((p) => p.id === old.id))]
          : ports;
      const handles = measured
        ? bounds.map(({ id, type, side, offset }) => ({
            id,
            type,
            position: side as Position,
            width: 12,
            height: 12,
            x:
              (side === 'left'
                ? 1
                : side === 'right'
                  ? measured.width - 1
                  : 1 + (measured.width - 2) * offset) - 6,
            y:
              (side === 'top'
                ? 1
                : side === 'bottom'
                  ? measured.height - 1
                  : 1 + (measured.height - 2) * offset) - 6,
          }))
        : undefined;
      out.push({
        id,
        type: 'roadmapNode',
        position: record.position,
        selected: selectedSet.has(id) || selectedNodeId === id,
        handles,
        data,
        className: related.nodes.has(id) ? 'ef-neighbor' : undefined,
        ...(measured ? { measured } : {}),
      });
    }
    return out;
  }, [nodeIds, nodesById, selectedSet, selectedNodeId, measuredById, routing, related]);

  const selectedEdgeSet = useMemo(() => new Set(selectedEdgeIds), [selectedEdgeIds]);

  const rfEdges: Edge[] = useMemo(
    () =>
      visible.map((e) => ({
        id: e.id,
        source: e.sourceNodeId,
        target: e.targetNodeId,
        sourceHandle: e.sourceHandle,
        targetHandle: e.targetHandle,
        type: 'dependencyEdge',
        selected: selectedEdgeSet.has(e.id),
        data: routing.routes.get(e.id),
        className: selectedNodeId
          ? related.links.has(e.id)
            ? 'ef-connected'
            : 'ef-muted'
          : undefined,
        zIndex: related.links.has(e.id) ? 1 : 0,
      })),
    [visible, selectedEdgeSet, selectedNodeId, routing, related]
  );

  const onNodesChange = useCallback(
    (changes: NodeChange[]) => {
      let dimPatch: Record<string, { width: number; height: number }> | null = null;
      for (const ch of changes) {
        if (ch.type === 'dimensions' && ch.dimensions) {
          dimPatch = dimPatch ?? {};
          dimPatch[ch.id] = {
            width: ch.dimensions.width,
            height: ch.dimensions.height,
          };
        } else if (ch.type === 'position' && ch.position) {
          setNodePositionLive(ch.id, ch.position);
        } else if (ch.type === 'select') {
          setSelectedIds((prev) => {
            const next = new Set(prev);
            if (ch.selected) next.add(ch.id);
            else next.delete(ch.id);
            return Array.from(next);
          });
        }
      }
      if (dimPatch) {
        const patch = dimPatch;
        setMeasuredById((prev) => {
          let changed = false;
          for (const [id, d] of Object.entries(patch)) {
            const p = prev[id];
            if (!p || p.width !== d.width || p.height !== d.height) {
              changed = true;
              break;
            }
          }
          return changed ? { ...prev, ...patch } : prev;
        });
      }
    },
    [setNodePositionLive]
  );

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    for (const ch of changes) {
      if (ch.type === 'select') {
        setSelectedEdgeIds((prev) => {
          const next = new Set(prev);
          if (ch.selected) next.add(ch.id);
          else next.delete(ch.id);
          return Array.from(next);
        });
      }
    }
  }, []);

  const onNodeDragStart: OnNodeDrag = useCallback((_event, node, draggedNodes) => {
    const map = new Map<string, { x: number; y: number }>();
    const list = draggedNodes.length > 0 ? draggedNodes : [node];
    for (const item of list) {
      const stored = useWorkspaceStore.getState().nodesById[item.id];
      map.set(item.id, stored ? { ...stored.position } : { ...item.position });
    }
    dragOriginsRef.current = map;
  }, []);

  const onNodeDragStop: OnNodeDrag = useCallback(
    (_event, node, draggedNodes) => {
      const list = draggedNodes.length > 0 ? draggedNodes : [node];
      const moves: Array<{
        id: string;
        from: { x: number; y: number };
        to: { x: number; y: number };
      }> = [];
      for (const item of list) {
        const origin = dragOriginsRef.current.get(item.id);
        if (origin) {
          moves.push({
            id: item.id,
            from: origin,
            to: { x: Math.round(item.position.x), y: Math.round(item.position.y) },
          });
        }
      }
      dragOriginsRef.current.clear();
      commitNodePositionsDrag(moves);
    },
    [commitNodePositionsDrag]
  );

  const onConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target) return;
      const res = addDependencyEdge(connection.source, connection.target, connection);
      if (!res.ok) {
        pushToast({
          kind: 'error',
          title: 'Không thể tạo Dependency',
          description: res.messageVi,
        });
      } else {
        pushToast({
          kind: 'success',
          title: 'Đã thêm kết nối phụ thuộc',
        });
      }
    },
    [addDependencyEdge, pushToast]
  );

  const onMoveEnd = useCallback(
    (_event: MouseEvent | TouchEvent | null, viewport: Viewport) => {
      updateViewport({
        x: Math.round(viewport.x),
        y: Math.round(viewport.y),
        zoom: Math.round(viewport.zoom * 1000) / 1000,
      });
    },
    [updateViewport]
  );

  // Canvas-local keyboard shortcuts (Copy / Paste / Delete) when not typing in an input
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const ui = useUIStore.getState();
      if (
        ui.commandPaletteOpen ||
        ui.aiImportModalOpen ||
        ui.createProjectModalOpen ||
        e.defaultPrevented
      )
        return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') {
        const targets =
          selectedIds.length > 0 ? selectedIds : selectedNodeId ? [selectedNodeId] : [];
        if (targets.length > 0) {
          e.preventDefault();
          const count = copyNodesToClipboard(targets);
          pushToast({
            kind: 'info',
            title: `Đã sao chép ${count} node vào bộ nhớ tạm`,
          });
        }
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') {
        const pasted = pasteNodesFromClipboard();
        if (pasted.length > 0) {
          e.preventDefault();
          setSelectedIds(pasted);
          pushToast({
            kind: 'success',
            title: `Đã dán ${pasted.length} node`,
          });
        }
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        const nodesToDel =
          selectedIds.length > 0 ? selectedIds : selectedNodeId ? [selectedNodeId] : [];
        if (nodesToDel.length > 0 || selectedEdgeIds.length > 0) {
          e.preventDefault();
          deleteElements(nodesToDel, selectedEdgeIds);
          setSelectedIds([]);
          setSelectedEdgeIds([]);
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    selectedIds,
    selectedNodeId,
    selectedEdgeIds,
    copyNodesToClipboard,
    pasteNodesFromClipboard,
    deleteElements,
    pushToast,
  ]);

  const [highlight, setHighlight] = useState(0);
  const searchList = useRef<HTMLDivElement>(null);
  const focusRequest = useUIStore((s) => s.focusRequest);
  useEffect(() => {
    setHighlight(0);
  }, [canvasSearchQuery, canvasSearchOpen]);
  useEffect(() => {
    searchList.current?.children[highlight]?.scrollIntoView?.({ block: 'nearest' });
  }, [highlight]);
  const matchingSearchNodes = useMemo(() => {
    const q = searchKey(canvasSearchQuery);
    if (!q) return [];
    return nodeIds
      .map((id) => nodesById[id])
      .filter((n) => n && searchKey(n.title).includes(q));
  }, [canvasSearchQuery, nodeIds, nodesById]);

  const openResult = useCallback(
    (id: string, pendingOnly = false) => {
      const node = useWorkspaceStore.getState().nodesById[id];
      if (!node) return;
      useInspectorStore.getState().setActiveTab('tasks');
      setCanvasSearchOpen(false);
      setSelectedIds([id]);
      setSelectedEdgeIds([]);
      selectNode(id, true);
      useInspectorStore.setState({
        subtaskSearch: '',
        priorityFilter: 'ALL',
        statusFilter: pendingOnly ? 'PENDING' : 'ALL',
        expandedSubtaskId: null,
      });
      const { position } = node;
      requestAnimationFrame(() => {
        const frame = frameRef.current;
        if (!frame) return;
        const zoom = Math.min(1, (frame.clientWidth - 40) / ROADMAP_NODE_WIDTH);
        void reactFlow.setViewport({
          zoom,
          x: frame.clientWidth / 2 - (position.x + ROADMAP_NODE_WIDTH / 2) * zoom,
          y: frame.clientHeight / 2 - (position.y + ROADMAP_NODE_HEIGHT / 2) * zoom,
        });
      });
    },
    [reactFlow, selectNode, setCanvasSearchOpen]
  );
  useEffect(() => {
    if (focusRequest && useUIStore.getState().focusRequest === focusRequest) {
      useUIStore.setState({ focusRequest: null });
      openResult(focusRequest.id, focusRequest.pendingOnly);
    }
  }, [focusRequest, openResult]);
  if (!activeProject) {
    return (
      <div className="flex-1 flex items-center justify-center bg-canvas p-8">
        <div className="max-w-md w-full rounded-panel bg-sidebar/90 border border-border/45 p-6 text-center space-y-4">
          <h2 className="text-lg font-semibold text-content-primary">Chưa có dự án</h2>
          <p className="text-xs text-content-secondary leading-relaxed">
            Bắt đầu bằng cách tạo một dự án mới hoặc nhập lộ trình JSON từ AI bất kỳ (ChatGPT,
            Gemini, Claude).
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setCreateProjectModalOpen(true)}
              className="px-4 py-2 rounded-control ef-gradient-primary text-xs font-semibold text-white"
            >
              Tạo dự án mới
            </button>
            <button
              type="button"
              onClick={() => setAiImportModalOpen(true)}
              className="px-4 py-2 rounded-control bg-elevated/60 hover:bg-elevated border border-border/50 text-xs font-medium text-content-primary"
            >
              AI Import JSON
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 flex h-full min-h-0 min-w-0 relative bg-canvas">
      {/* Main Infinite Canvas */}
      <div ref={frameRef} className="ef-canvas flex-1 h-full relative min-w-0">
        {/* Floating Canvas Search Bar (Ctrl+F) */}
        {canvasSearchOpen && (
          <div className="absolute top-3 left-3 z-30 w-96 max-w-[92%] rounded-card bg-main shadow-lg border border-border/60 p-2.5 space-y-2">
            <div className="flex items-center gap-2">
              <Search className="w-3.5 h-3.5 text-accent-pink shrink-0" />
              <input
                type="text"
                autoFocus
                value={canvasSearchQuery}
                aria-label="Tìm trên sơ đồ"
                role="combobox"
                aria-controls="ef-results"
                aria-expanded={!!canvasSearchQuery.trim()}
                aria-activedescendant={
                  matchingSearchNodes.length ? 'ef-result-' + highlight : undefined
                }
                onKeyDown={(e) => {
                  if (e.nativeEvent.isComposing) return;
                  const count = matchingSearchNodes.length;
                  if (!count) return;
                  if (e.key === 'Enter') openResult(matchingSearchNodes[highlight % count].id);
                  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault();
                    setHighlight((i) => (i + (e.key === 'ArrowUp' ? -1 : 1) + count) % count);
                  }
                }}
                onChange={(e) => setCanvasSearchQuery(e.target.value)}
                placeholder="Nhập tên node và nhấn Enter"
                className="flex-1 min-w-0 bg-transparent text-base text-content-primary placeholder:text-content-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCanvasSearchOpen(false)}
                className="ef-tool"
                aria-label="Đóng tìm kiếm"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            {canvasSearchQuery.trim().length > 0 && (
              <div
                ref={searchList}
                id="ef-results"
                role="listbox"
                className="max-h-56 overflow-y-auto border-t border-border/30 pt-1.5 space-y-1"
              >
                {matchingSearchNodes.length === 0 ? (
                  <div className="text-[11px] text-content-muted px-1 py-1">
                    Không tìm thấy node phù hợp.
                  </div>
                ) : (
                  matchingSearchNodes.map((n, index) => (
                    <button
                      key={n.id}
                      id={'ef-result-' + index}
                      role="option"
                      aria-selected={highlight === index}
                      type="button"
                      onClick={() => openResult(n.id)}
                      className="w-full text-left px-2 py-2 rounded-[7px] hover:bg-elevated/60 aria-selected:bg-elevated text-sm text-content-primary truncate block"
                    >
                      {n.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}

        {/* Empty Roadmap Overlay Hint */}
        {nodeIds.length === 0 && (
          <div className="absolute inset-0 z-10 pointer-events-none flex items-center justify-center">
            <div className="pointer-events-auto rounded-panel bg-sidebar/90 border border-border/50 px-6 py-5 text-center max-w-sm space-y-3">
              <div className="text-sm font-semibold text-content-primary">
                Canvas đang trống
              </div>
              <p className="text-xs text-content-secondary">
                Nhấn{' '}
                <kbd className="px-1.5 py-0.5 rounded bg-canvas border border-border/40 font-mono">
                  Ctrl+N
                </kbd>{' '}
                hoặc chuột phải lên canvas để tạo node mục tiêu đầu tiên.
              </p>
              <button
                type="button"
                onClick={() => createNode({ position: { x: 260, y: 160 } })}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-control ef-gradient-primary text-xs font-semibold text-white"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tạo node đầu tiên</span>
              </button>
            </div>
          </div>
        )}

        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={NODE_TYPES}
          edgeTypes={EDGE_TYPES}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onNodeDragStart={onNodeDragStart}
          onNodeDragStop={onNodeDragStop}
          onConnect={onConnect}
          isValidConnection={validConnection}
          onEdgeClick={() => {
            selectNode(null, false);
            setSelectedIds([]);
          }}
          onMoveEnd={onMoveEnd}
          onNodeClick={(e, node) => {
            if (e.ctrlKey || e.shiftKey) {
              // React Flow manages the multi-selection. An open inspector should
              // not force its original node to remain selected independently.
              if (selectedNodeId) {
                previousNode.current = null;
                if (selectedNodeId !== node.id)
                  setSelectedIds((ids) => Array.from(new Set([...ids, selectedNodeId])));
                selectNode(null, false);
              }
              return;
            }
            setCanvasSearchOpen(false);
            setSelectedEdgeIds([]);
            selectNode(node.id, true);
            setSelectedIds([node.id]);
          }}
          onPaneClick={() => {
            setCanvasSearchOpen(false);
            selectNode(null, false);
            setSelectedIds([]);
            setSelectedEdgeIds([]);
            setContextMenu(null);
          }}
          onPaneContextMenu={(e) => {
            e.preventDefault();
            const flowPos = reactFlow.screenToFlowPosition({
              x: e.clientX,
              y: e.clientY,
            });
            setContextMenu({
              kind: 'pane',
              clientX: e.clientX,
              clientY: e.clientY,
              flowPos: {
                x: Math.round(flowPos.x),
                y: Math.round(flowPos.y),
              },
            });
          }}
          onNodeContextMenu={(e, node) => {
            e.preventDefault();
            selectNode(node.id, true);
            setContextMenu({
              kind: 'node',
              clientX: e.clientX,
              clientY: e.clientY,
              targetId: node.id,
            });
          }}
          onEdgeContextMenu={(e, edge) => {
            e.preventDefault();
            setContextMenu({
              kind: 'edge',
              clientX: e.clientX,
              clientY: e.clientY,
              targetId: edge.id,
            });
          }}
          selectionOnDrag={false}
          selectionMode={SelectionMode.Partial}
          panActivationKeyCode="Space"
          multiSelectionKeyCode={['Shift', 'Control']}
          deleteKeyCode={null}
          attributionPosition="bottom-center"
          minZoom={0.22}
          maxZoom={2.2}
          style={{ backgroundColor: 'var(--ef-canvas)' }}
        >
          {canvasGrid && (
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.45}
              color="var(--ef-canvas-dot)"
            />
          )}

          <Panel
            position="top-left"
            className="flex items-center flex-wrap justify-start gap-2 max-w-[94%]"
          >
            <div role="toolbar" aria-label="Hiển thị phụ thuộc" className="ef-dock text-sm">
              <span className="ef-fit-label px-2 text-content-muted">Liên kết</span>
              {([false, true] as const).map((all) => (
                <button
                  type="button"
                  key={String(all)}
                  aria-pressed={full === all}
                  className="ef-tool"
                  onClick={() => {
                    setFull(all);
                    setFocus('neighbors');
                  }}
                >
                  {all ? 'Toàn bộ' : 'Tối giản'} · {all ? edges.length : simple.length}
                </button>
              ))}
            </div>
            {selectedNodeId && (
              <div className="flex items-center gap-1">
                <select
                  value={focus}
                  aria-label="Tập trung vào phụ thuộc"
                  onChange={(e) => setFocus(e.target.value as FocusMode)}
                  className="rounded-control border border-border/60 bg-main text-content-secondary p-2 text-sm h-[40px] max-w-full"
                >
                  <option value="neighbors">Phụ thuộc trực tiếp</option>
                  <option value="direct">Tiên quyết trực tiếp</option>
                  <option value="ancestors">Tất cả tiên quyết</option>
                  <option value="unlocks">Sẽ mở khóa</option>
                </select>
                {focus !== 'neighbors' && (
                  <span className="rounded bg-sidebar p-1 text-[11px] text-content-secondary">
                    {related.nodes.size} node · {visible.length} cạnh
                  </span>
                )}
              </div>
            )}
          </Panel>
          <ZoomDock />

          {showMinimap && (
            <MiniMap
              position="bottom-right"
              style={{ width: 144, height: 96 }}
              pannable
              zoomable
              nodeColor={(n) => {
                const rec = useWorkspaceStore.getState().nodesById[n.id];
                const key = rec?.color ?? 'purple';
                return `var(--ef-node-${key}-border)`;
              }}
              nodeStrokeWidth={0}
              nodeBorderRadius={6}
              maskColor="rgb(var(--ef-canvas-rgb) / 0.6)"
            />
          )}
        </ReactFlow>

        {/* Right-click Context Menu */}
        {contextMenu && (
          <div
            style={{
              left: Math.min(contextMenu.clientX, window.innerWidth - 220),
              top: Math.min(contextMenu.clientY, window.innerHeight - 270),
            }}
            onClick={(e) => e.stopPropagation()}
            className="fixed z-50 w-52 rounded-card bg-sidebar border border-border/65 py-1.5 text-xs text-content-primary shadow-lg"
          >
            {contextMenu.kind === 'pane' && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    createNode({ position: contextMenu.flowPos });
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <Plus className="w-3.5 h-3.5 text-accent-pink" />
                  <span>Tạo node tại đây</span>
                </button>
                {hasClipboard && (
                  <button
                    type="button"
                    onClick={() => {
                      pasteNodesFromClipboard();
                      setContextMenu(null);
                    }}
                    className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                  >
                    <ClipboardPaste className="w-3.5 h-3.5 text-content-secondary" />
                    <span>Dán node (Ctrl+V)</span>
                  </button>
                )}
                <div className="my-1 border-t border-border/30" />
                <button
                  type="button"
                  onClick={() => {
                    applyAutoLayout('TB');
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <GitFork className="w-3.5 h-3.5 text-content-secondary" />
                  <span>Auto Layout (Trên xuống)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void reactFlow.fitView({ padding: 0.16, duration: 150 });
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <Maximize2 className="w-3.5 h-3.5 text-content-secondary" />
                  <span>Zoom to Fit</span>
                </button>
              </>
            )}

            {contextMenu.kind === 'node' && contextMenu.targetId && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    duplicateNodes([contextMenu.targetId!]);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <CopyPlus className="w-3.5 h-3.5 text-accent-pink" />
                  <span>Nhân bản node</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    copyNodesToClipboard([contextMenu.targetId!]);
                    setContextMenu(null);
                    pushToast({ kind: 'info', title: 'Đã sao chép node' });
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <Copy className="w-3.5 h-3.5 text-content-secondary" />
                  <span>Sao chép (Ctrl+C)</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const res = updateNode(contextMenu.targetId!, {
                      status: 'completed',
                      manualCompleted: true,
                    });
                    if (!res.ok && res.messageVi) {
                      pushToast({
                        kind: 'warning',
                        title: 'Chưa thể hoàn thành',
                        description: res.messageVi,
                      });
                    }
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-elevated/70 flex items-center gap-2"
                >
                  <CheckCircle2 className="w-3.5 h-3.5 text-status-success" />
                  <span>Đánh dấu hoàn thành</span>
                </button>
                <div className="px-3 py-1.5 border-t border-border/30">
                  <div className="text-[10.5px] text-content-muted mb-1.5">Đổi màu nhanh</div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    {NODE_COLOR_LIST.map((c) => (
                      <button
                        key={c.key}
                        type="button"
                        title={c.labelVi}
                        onClick={() => {
                          updateNode(contextMenu.targetId!, { color: c.key });
                          setContextMenu(null);
                        }}
                        className="w-4 h-4 rounded-full border border-white/25 hover:scale-110 transition-transform"
                        style={{ backgroundColor: c.borderVar }}
                      />
                    ))}
                  </div>
                </div>
                <div className="my-1 border-t border-border/30" />
                <button
                  type="button"
                  onClick={() => {
                    deleteElements([contextMenu.targetId!]);
                    setContextMenu(null);
                  }}
                  className="w-full px-3 py-1.5 text-left hover:bg-status-error/20 text-status-error flex items-center gap-2"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Xóa node</span>
                </button>
              </>
            )}

            {contextMenu.kind === 'edge' && contextMenu.targetId && (
              <button
                type="button"
                onClick={() => {
                  removeDependencyEdge(contextMenu.targetId!);
                  setContextMenu(null);
                }}
                className="w-full px-3 py-1.5 text-left hover:bg-status-error/20 text-status-error flex items-center gap-2"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa kết nối phụ thuộc</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Resizable Right Inspector Panel */}
      <NodeInspector
        onFocusNode={(targetNodeId) => {
          const target = useWorkspaceStore.getState().nodesById[targetNodeId];
          selectNode(targetNodeId, true);
          if (target) {
            void reactFlow.setCenter(target.position.x + 143, target.position.y + 71, {
              zoom: 0.95,
              duration: 150,
            });
          }
        }}
      />
    </div>
  );
};

export const RoadmapCanvas: React.FC = () => (
  <ReactFlowProvider>
    <RoadmapCanvasInner />
  </ReactFlowProvider>
);
