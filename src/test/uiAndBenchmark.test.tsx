import { describe, expect, it, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { searchKey } from '@/features/ui/searchEngine';
import { App } from '@/App';
import { IndexedDbAdapter } from '@/features/persistence/indexedDbAdapter';
import { setPersistenceAdapterForTesting } from '@/features/persistence/persistenceService';
import { useWorkspaceStore } from '@/features/projects/useWorkspaceStore';
import { validateRoadmapImportJson } from '@/features/import-export/importEngine';

describe('Performance Benchmarks & Render Isolation (Section 12)', () => {
  beforeEach(() => {
    setPersistenceAdapterForTesting(
      new IndexedDbAdapter(`bench_db_${Date.now()}_${Math.random()}`)
    );
  });

  it('handles 100 nodes and 3,000 subtasks smoothly with reference-isolated checkbox updates', async () => {
    const store = useWorkspaceStore.getState();
    await store.initializeWorkspace();

    // Generate a 100-node, 3,000-subtask (30 tasks/node), 120-edge DAG payload
    const nodes = Array.from({ length: 100 }, (_, i) => ({
      id: `n_${i}`,
      title: `Module ${i + 1}`,
      color: (['blue', 'purple', 'orange', 'pink', 'teal'] as const)[i % 5],
      position: { x: (i % 10) * 320, y: Math.floor(i / 10) * 200 },
      subtasks: Array.from({ length: 30 }, (__, j) => ({
        id: `s_${i}_${j}`,
        title: `Subtask ${i + 1}.${j + 1}`,
        priority: j < 10 ? 'S' : j < 20 ? 'A' : 'B',
        completed: false,
      })),
    }));

    const edges: Array<{ id: string; source: string; target: string }> = [];
    for (let i = 0; i < 90; i++) {
      edges.push({ id: `e1_${i}`, source: `n_${i}`, target: `n_${i + 10}` });
      if (i % 3 === 0 && i + 1 < 100) {
        edges.push({ id: `e2_${i}`, source: `n_${i}`, target: `n_${i + 1}` });
      }
    }

    const tImportStart = performance.now();
    const check = validateRoadmapImportJson(
      JSON.stringify({
        schemaVersion: '1.0',
        project: { name: '100-Node Stress Benchmark', dependencyMode: 'soft' },
        nodes,
        edges,
      })
    );
    expect(check.ok).toBe(true);
    if (!check.ok) return;

    await store.importRoadmapPayload(check.payload);
    const importMs = performance.now() - tImportStart;

    const afterImport = useWorkspaceStore.getState();
    expect(afterImport.nodeIds).toHaveLength(100);
    expect(afterImport.projectProgress.totalSubtasks).toBe(3000);
    expect(importMs).toBeLessThan(1500);

    // Snapshot metric object references across all 100 nodes BEFORE ticking 1 checkbox
    const targetNodeId = afterImport.nodeIds[0];
    const targetSubId = afterImport.subtasksByNodeId[targetNodeId][0].id;
    const prevNodesById = afterImport.nodesById;
    const prevMetricsById = afterImport.nodeMetricsById;

    // Benchmark single checkbox tick latency
    const tTickStart = performance.now();
    store.toggleSubtask(targetNodeId, targetSubId);
    const tickMs = performance.now() - tTickStart;

    const afterTick = useWorkspaceStore.getState();
    expect(afterTick.projectProgress.completedSubtasks).toBe(1);
    expect(tickMs).toBeLessThan(35);

    // Verify zero canvas node reference churn AND metric reference preservation on unaffected 99 nodes!
    expect(afterTick.nodesById).toBe(prevNodesById);
    let unchangedMetricRefs = 0;
    for (const id of afterTick.nodeIds) {
      if (id !== targetNodeId && afterTick.nodeMetricsById[id] === prevMetricsById[id]) {
        unchangedMetricRefs++;
      }
    }
    expect(unchangedMetricRefs).toBe(99);
  });

  it('keeps 30 plans separate across immediate switches, reload, duplication and deletion', async () => {
    const store = useWorkspaceStore.getState();
    const current = useWorkspaceStore.getState;
    await store.initializeWorkspace();
    const plans = [];
    for (let i = 0; i < 30; i++) {
      const id = await store.createProject({ name: 'Kế hoạch ' + i });
      const first = current().nodeIds[0];
      const second = store.createNode({ title: 'Tiếp theo' })!;
      const task = store.addSubtask(first, { title: 'Việc ' + i })!;
      store.addSubtask(second, { title: 'Kiểm tra' });
      expect(store.addDependencyEdge(first, second).ok).toBe(true);
      if (i % 2 === 0) store.toggleSubtask(first, task);
      plans.push({ id, first, second, i });
    }
    await store.switchProject(plans[4].id);
    await store.initializeWorkspace();
    expect(current().activeProject?.id).toBe(plans[4].id);
    const copy = await store.duplicateProject(plans[4].id);
    const copyNode = current().nodeIds[0];
    expect(copyNode).not.toBe(plans[4].first);
    store.toggleSubtask(copyNode, current().subtasksByNodeId[copyNode][0].id);
    await store.switchProject(plans[4].id);
    expect(current().projectProgress.percent).toBe(50);
    await store.switchProject(copy);
    expect(current().projectProgress.percent).toBe(0);
    await store.deleteProject(copy);
    await store.initializeWorkspace();
    expect(current().projects.some((p) => p.id === copy)).toBe(false);
    for (const { id, first, second, i } of plans.reverse()) {
      await store.switchProject(id);
      const state = current();
      expect(state.activeProject?.id).toBe(id);
      expect(state.nodeIds).toEqual([first, second]);
      expect(state.subtasksByNodeId[first][0].title).toBe('Việc ' + i);
      expect(state.projectProgress.percent).toBe(i % 2 === 0 ? 50 : 0);
      expect(state.edges).toMatchObject([
        { projectId: id, sourceNodeId: first, targetNodeId: second },
      ]);
      expect(state.past).toHaveLength(0);
    }
  }, 20000);

  it('releases inactive project graphs cleanly across 20 project switches without state leak', async () => {
    const store = useWorkspaceStore.getState();
    await store.initializeWorkspace();

    const p1Id = useWorkspaceStore.getState().activeProject!.id;
    const p2Id = await store.createProject({ name: 'Second Project' });
    store.createNode({ title: 'Extra Node' });
    await useWorkspaceStore.getState().flushPendingWrites();

    const tStart = performance.now();
    for (let i = 0; i < 20; i++) {
      await store.switchProject(i % 2 === 0 ? p1Id : p2Id);
    }
    const avgSwitchMs = (performance.now() - tStart) / 20;

    const finalState = useWorkspaceStore.getState();
    expect(avgSwitchMs).toBeLessThan(100);
    // Only active project's nodes are held in nodesById, and undo stacks are cleanly reset on switch
    expect(finalState.activeProject?.id).toBe(p2Id);
    expect(finalState.nodeIds).toHaveLength(2);
    expect(finalState.past).toHaveLength(0);
    expect(finalState.future).toHaveLength(0);
  });
});

describe('Vietnamese search', () => {
  it('matches composed and decomposed labels, đ and extra spaces', () => {
    expect(searchKey('  ĐẠI SỐ   tuyến tính '.normalize('NFD'))).toBe('dai so tuyen tinh');
    expect(searchKey('Đạo hàm')).toBe(searchKey('dao ham'));
  });
});

describe('UI End-to-End Acceptance Flow (<App />)', () => {
  beforeEach(() => {
    setPersistenceAdapterForTesting(
      new IndexedDbAdapter(`ui_db_${Date.now()}_${Math.random()}`)
    );
  });

  it('renders seed project, switches views under 150ms, opens AI Import & Command Palette', async () => {
    render(<App />);

    // Wait for workspace bootstrap & seed project title in toolbar
    await waitFor(() => {
      expect(
        screen.getAllByText(/AI Mathematics — S & A Tier Roadmap/i).length
      ).toBeGreaterThan(0);
    });

    expect(screen.getByTestId('toolbar-progress')).toHaveTextContent('0/135 nhiệm vụ · 0%');

    // Navigate across views and measure switching responsiveness
    const navStats = screen.getByRole('button', { name: 'Thống kê' });
    fireEvent.click(navStats);
    await waitFor(() => {
      expect(screen.getByText(/^Tiến độ hoàn thành$/i)).toBeInTheDocument();
    });

    // Once loaded, view switching must complete well under 150ms
    const navRoadmap = screen.getByRole('button', { name: 'Roadmap' });
    fireEvent.click(navRoadmap);

    const layout = screen.getByRole('button', { name: 'Bố trí' });
    fireEvent.click(layout);
    expect(screen.getByRole('button', { name: 'Từ trái sang phải' })).toBeVisible();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(layout).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(screen.getByRole('button', { name: 'Tìm node' }));
    const search = screen.getByLabelText('Tìm trên sơ đồ');
    fireEvent.change(search, { target: { value: 'dai so tuyen tinh' } });
    fireEvent.keyDown(search, { key: 'Enter' });
    expect(screen.queryByLabelText('Tìm trên sơ đồ')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Tên node')).toHaveValue('Đại số tuyến tính');
    expect(screen.getByRole('button', { name: 'Thêm nhiệm vụ' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Đóng chi tiết' }));
    fireEvent.click(screen.getByRole('button', { name: /^Giải tích nhiều biến/ }));
    expect(screen.getByLabelText('Tên node')).toHaveValue('Giải tích nhiều biến');
    fireEvent.click(screen.getByRole('button', { name: 'Còn 12' }));
    fireEvent.click(screen.getByRole('button', { name: /Đánh dấu Đạo hàm riêng/ }));
    expect(screen.getByRole('button', { name: 'Còn 11' })).toHaveAttribute(
      'aria-pressed',
      'true'
    );
    expect(screen.queryByRole('button', { name: /Đánh dấu Đạo hàm riêng/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Hoàn tác' }));
    fireEvent.click(screen.getByRole('button', { name: 'Đóng chi tiết' }));
    const before = useWorkspaceStore.getState().nodeIds;
    fireEvent.keyDown(window, { key: 'Delete' });
    expect(useWorkspaceStore.getState().nodeIds).toEqual(before);
    const tSwitch = performance.now();
    fireEvent.click(navStats);
    expect(screen.getByText(/^Tiến độ hoàn thành$/i)).toBeInTheDocument();
    const switchElapsedMs = performance.now() - tSwitch;
    expect(switchElapsedMs).toBeLessThan(150);

    // Open AI Import modal and test invalid JSON rejection
    const aiImportBtn = screen.getByRole('button', { name: /Nhập JSON/i });
    fireEvent.click(aiImportBtn);
    const step2Btn = screen.getByRole('button', {
      name: /2\. Dán & Validate JSON/i,
    });
    fireEvent.click(step2Btn);

    const jsonArea = screen.getByPlaceholderText(/\{"schemaVersion": "1\.0"/i);
    fireEvent.change(jsonArea, {
      target: { value: '{"schemaVersion":"0.1","project":{"name":""},"nodes":[]}' },
    });

    expect(screen.getByTestId('import-validation-errors')).toBeInTheDocument();

    // Valid JSON shows preview card!
    fireEvent.change(jsonArea, {
      target: {
        value: JSON.stringify({
          schemaVersion: '1.0',
          project: { name: 'Valid Imported Roadmap' },
          nodes: [
            {
              id: 'v1',
              title: 'Imported Node 1',
              subtasks: [{ title: 'Imported Task 1', priority: 'S' }],
            },
          ],
          edges: [],
        }),
      },
    });

    expect(screen.getByTestId('import-preview-card')).toBeInTheDocument();

    // Close modal with Escape, open Command Palette with Ctrl+K
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    expect(screen.getByPlaceholderText(/Tìm lệnh, node, dự án/i)).toBeInTheDocument();
  });
});
