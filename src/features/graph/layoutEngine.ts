import dagre from '@dagrejs/dagre';
import type {
  DependencyEdgeRecord,
  RoadmapNodeRecord,
} from '@/shared/types/domain';

export const ROADMAP_NODE_WIDTH = 286;
export const ROADMAP_NODE_HEIGHT = 142;

export function computeAutoLayoutPositions(
  nodes: Pick<RoadmapNodeRecord, 'id'>[],
  edges: Pick<DependencyEdgeRecord, 'sourceNodeId' | 'targetNodeId'>[],
  direction: 'TB' | 'LR' = 'TB'
): Map<string, { x: number; y: number }> {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({
    rankdir: direction,
    nodesep: direction === 'TB' ? 68 : 54,
    ranksep: direction === 'TB' ? 88 : 110,
    marginx: 60,
    marginy: 60,
     ranker: 'network-simplex',
  });

  for (const node of nodes) {
    g.setNode(node.id, {
      width: ROADMAP_NODE_WIDTH,
      height: ROADMAP_NODE_HEIGHT,
    });
  }

  for (const edge of edges) {
    if (g.hasNode(edge.sourceNodeId) && g.hasNode(edge.targetNodeId)) {
      g.setEdge(edge.sourceNodeId, edge.targetNodeId);
    }
  }

  dagre.layout(g);

  const positions = new Map<string, { x: number; y: number }>();
  for (const node of nodes) {
    const layoutNode = g.node(node.id);
    if (layoutNode) {
      positions.set(node.id, {
        x: Math.round(layoutNode.x - ROADMAP_NODE_WIDTH / 2),
        y: Math.round(layoutNode.y - ROADMAP_NODE_HEIGHT / 2),
      });
    } else {
      positions.set(node.id, { x: 0, y: 0 });
    }
  }

  return positions;
}
