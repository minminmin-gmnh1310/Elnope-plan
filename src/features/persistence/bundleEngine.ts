import seed from '@/features/import-export/data/seed-ai-math-roadmap.json';
import { edgeHandles, validateBundle } from '@/features/dependencies/dependencyEngine';
import type { ProjectBundle, ProjectRecord, RoadmapNodeRecord } from '@/shared/types/domain';

export function isOriginalSample(project: ProjectRecord, nodes: RoadmapNodeRecord[]) {
  return (
    project.name === seed.project.name &&
    seed.nodes.every((n) =>
      nodes.some((v) => v.title === n.title && v.createdAt === project.createdAt)
    )
  );
}

// Legacy browser data and v1 JSON snapshots have no ports or per-edge rules.
export function upgradeBundle(bundle: ProjectBundle): ProjectBundle {
  validateBundle(bundle);
  const { project, nodes } = bundle;
  const titles = new Map(nodes.map((n) => [n.id, n.title]));
  const seedIds = new Map(seed.nodes.map((n) => [n.title, n.id]));
  const original = isOriginalSample(project, nodes);
  return {
    ...bundle,
    edges: bundle.edges.map((e) => {
      const from = seedIds.get(titles.get(e.sourceNodeId)!);
      const to = seedIds.get(titles.get(e.targetNodeId)!);
      const sample =
        original &&
        e.createdAt === project.createdAt &&
        seed.edges.some((v) => v.source === from && v.target === to);
      return {
        ...e,
        ...edgeHandles(e.id),
        requirement: e.requirement ?? (sample ? 's-tier' : 'all'),
        dependencyType: e.dependencyType ?? null,
        threshold: e.threshold ?? null,
      };
    }),
  };
}
