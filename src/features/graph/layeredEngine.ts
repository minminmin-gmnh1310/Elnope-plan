import ELK from 'elkjs/lib/elk-api';
import type { ElkNode } from 'elkjs/lib/elk-api';
import workerUrl from 'elkjs/lib/elk-worker.min.js?url';
import type { DependencyEdgeRecord } from '@/shared/types/domain';
import { edgeHandles } from '@/features/dependencies/dependencyEngine';
import type { Box, LayoutHints, Point } from './routingEngine';

export async function layeredLayout(
  boxes: Box[],
  edges: DependencyEdgeRecord[],
  horizontal: boolean
): Promise<LayoutHints> {
  const elk = new ELK({ workerFactory: () => new Worker(workerUrl) });
  try {
    const graph: ElkNode = {
      id: 'root',
      layoutOptions: {
        'elk.algorithm': 'layered',
        'elk.direction': horizontal ? 'RIGHT' : 'DOWN',
        'elk.edgeRouting': 'ORTHOGONAL',
        'elk.layered.crossingMinimization.strategy': 'LAYER_SWEEP',
        'elk.layered.spacing.nodeNodeBetweenLayers': '108',
        'elk.spacing.nodeNode': '72',
        'elk.layered.spacing.edgeEdgeBetweenLayers': '18',
        'elk.spacing.edgeEdge': '18',
        'elk.padding': '[top=60,left=60,bottom=60,right=60]',
      },
      children: boxes.map(({ id, width, height }) => ({
        id,
        width,
        height,
        layoutOptions: { 'elk.portConstraints': 'FIXED_SIDE' },
        ports: edges
          .filter((e) => e.sourceNodeId === id || e.targetNodeId === id)
          .map((e) => {
            const source = e.sourceNodeId === id;
            const h = edgeHandles(e.id);
            return {
              id: source ? h.sourceHandle : h.targetHandle,
              width: 0,
              height: 0,
              layoutOptions: {
                'elk.port.side': horizontal
                  ? source
                    ? 'EAST'
                    : 'WEST'
                  : source
                    ? 'SOUTH'
                    : 'NORTH',
              },
            };
          }),
      })),
      edges: edges.map((e) => ({
        id: e.id,
        sources: [edgeHandles(e.id).sourceHandle],
        targets: [edgeHandles(e.id).targetHandle],
      })),
    };
    const result = await elk.layout(graph);
    const placed = new Map<string, Box>(),
      paths = new Map<string, Point[]>();
    for (const n of result.children ?? [])
      placed.set(n.id, { id: n.id, width: n.width!, height: n.height!, x: n.x!, y: n.y! });
    for (const e of result.edges ?? []) {
      const section = e.sections?.[0];
      if (section)
        paths.set(e.id, [section.startPoint, ...(section.bendPoints ?? []), section.endPoint]);
    }
    return { boxes: placed, paths, horizontal };
  } finally {
    elk.terminateWorker();
  }
}
