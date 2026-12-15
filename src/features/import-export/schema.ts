import { z } from 'zod';

export const AI_IMPORT_SCHEMA_VERSION = '1.0' as const;
export const MAX_IMPORT_JSON_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
export const MAX_IMPORT_NODES = 500;
export const MAX_IMPORT_SUBTASKS = 15000;
export const MAX_IMPORT_EDGES = 2500;

export const NodeColorSchema = z.enum([
  'blue',
  'purple',
  'orange',
  'yellow',
  'red',
  'green',
  'pink',
  'teal',
  'indigo',
]);

export const NodeStatusSchema = z.enum([
  'not_started',
  'in_progress',
  'completed',
  'blocked',
  'on_hold',
]);

export const SubtaskStatusSchema = z.enum(['todo', 'in_progress', 'done']);

export const DependencyModeSchema = z.enum(['soft', 'hard']);

export const ImportPriorityDefSchema = z.object({
  code: z.string().trim().min(1).max(12),
  label: z.string().trim().min(1).max(40),
  description: z.string().trim().max(120).optional().default(''),
  colorToken: z.string().trim().max(60).optional(),
  order: z.number().int().min(0).max(100).optional(),
});

export const ImportReferenceLinkSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  title: z.string().trim().min(1).max(200),
  url: z.string().trim().max(1000).optional().default(''),
  note: z.string().trim().max(500).optional().default(''),
});

export const ImportSubtaskSchema = z.object({
  required: z.boolean().optional(),
  id: z.string().trim().min(1).max(120).optional(),
  title: z.string().trim().min(1, 'Tên nhiệm vụ không được để trống').max(400),
  description: z.string().max(4000).optional().default(''),
  completed: z.boolean().optional().default(false),
  status: SubtaskStatusSchema.optional(),
  priority: z.string().trim().min(1).max(12).optional().default('A'),
  notes: z.string().max(8000).optional().default(''),
  referenceUrl: z.string().trim().max(1000).optional().default(''),
  deadline: z.string().trim().max(40).nullable().optional().default(null),
  estimatedMinutes: z.number().int().min(1).max(100000).nullable().optional().default(null),
});

export const ImportNodeSchema = z.object({
  id: z.string().trim().min(1, 'Node cần có ID định danh').max(120),
  title: z.string().trim().min(1, 'Tên node không được để trống').max(240),
  description: z.string().max(5000).optional().default(''),
  icon: z.string().trim().min(1).max(60).optional().default('BookOpen'),
  color: NodeColorSchema.optional().default('purple'),
  status: NodeStatusSchema.optional().default('not_started'),
  manualCompleted: z.boolean().optional().default(false),
  position: z
    .object({
      x: z.number().finite(),
      y: z.number().finite(),
    })
    .optional(),
  referencesText: z.string().max(4000).optional().default(''),
  references: z.array(ImportReferenceLinkSchema).max(100).optional().default([]),
  notes: z.string().max(20000).optional().default(''),
  deadline: z.string().trim().max(40).nullable().optional().default(null),
  subtasks: z.array(ImportSubtaskSchema).max(2000).optional().default([]),
});

export const ImportEdgeSchema = z.object({
  sourceHandle: z.string().optional(),
  targetHandle: z.string().optional(),
  dependencyType: DependencyModeSchema.nullish(),
  requirement: z.enum(['all', 'required', 's-tier', 'threshold']).optional(),
  threshold: z.number().int().min(1).max(100).nullish(),
  id: z.string().trim().min(1).max(120).optional(),
  source: z.string().trim().min(1, 'Thiếu source node ID').max(120),
  target: z.string().trim().min(1, 'Thiếu target node ID').max(120),
  label: z.string().max(120).optional().default(''),
});

export const ImportProjectMetadataSchema = z.object({
  name: z.string().trim().min(1, 'Tên dự án không được để trống').max(180),
  description: z.string().max(4000).optional().default(''),
  icon: z.string().trim().min(1).max(60).optional().default('Network'),
  color: NodeColorSchema.optional().default('purple'),
  dependencyMode: DependencyModeSchema.optional().default('soft'),
  priorities: z.array(ImportPriorityDefSchema).min(1).max(10).optional(),
});

export const RoadmapImportPayloadSchema = z.object({
  schemaVersion: z.string().trim(),
  project: ImportProjectMetadataSchema,
  nodes: z
    .array(ImportNodeSchema)
    .min(1, 'Roadmap phải có ít nhất 1 node')
    .max(MAX_IMPORT_NODES),
  edges: z.array(ImportEdgeSchema).max(MAX_IMPORT_EDGES).optional().default([]),
});

export type RoadmapImportPayload = z.infer<typeof RoadmapImportPayloadSchema>;
