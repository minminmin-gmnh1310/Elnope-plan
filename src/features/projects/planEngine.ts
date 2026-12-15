import type { ProjectRecord } from '@/shared/types/domain';
export function organizePlan(
  project: ProjectRecord,
  change: { folder: string } | 'trash' | 'restore',
  at: string
): ProjectRecord {
  const settings = { ...project.settings };
  let isArchived = project.isArchived;
  if (change === 'trash') {
    settings.trash ??= { at, wasArchived: isArchived };
    isArchived = true;
  } else if (change === 'restore') {
    isArchived = settings.trash?.wasArchived ?? isArchived;
    delete settings.trash;
  } else if (change.folder.trim()) settings.folder = change.folder.trim();
  else delete settings.folder;
  return { ...project, settings, isArchived, updatedAt: at };
}
