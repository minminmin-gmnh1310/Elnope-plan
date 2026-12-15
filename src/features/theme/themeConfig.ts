import type {
  AppSettings,
  NodeColorKey,
  NodeStatus,
  PriorityDefinition,
} from '@/shared/types/domain';

export interface NodeColorMeta {
  key: NodeColorKey;
  labelVi: string;
  borderVar: string;
  tintVar: string;
}

export const NODE_COLOR_TOKENS: Record<NodeColorKey, NodeColorMeta> = {
  blue: {
    key: 'blue',
    labelVi: 'Xanh dương',
    borderVar: 'var(--ef-node-blue-border)',
    tintVar: 'var(--ef-node-blue-tint)',
  },
  purple: {
    key: 'purple',
    labelVi: 'Tím',
    borderVar: 'var(--ef-node-purple-border)',
    tintVar: 'var(--ef-node-purple-tint)',
  },
  orange: {
    key: 'orange',
    labelVi: 'Cam',
    borderVar: 'var(--ef-node-orange-border)',
    tintVar: 'var(--ef-node-orange-tint)',
  },
  yellow: {
    key: 'yellow',
    labelVi: 'Vàng',
    borderVar: 'var(--ef-node-yellow-border)',
    tintVar: 'var(--ef-node-yellow-tint)',
  },
  red: {
    key: 'red',
    labelVi: 'Đỏ',
    borderVar: 'var(--ef-node-red-border)',
    tintVar: 'var(--ef-node-red-tint)',
  },
  green: {
    key: 'green',
    labelVi: 'Xanh lá',
    borderVar: 'var(--ef-node-green-border)',
    tintVar: 'var(--ef-node-green-tint)',
  },
  pink: {
    key: 'pink',
    labelVi: 'Hồng',
    borderVar: 'var(--ef-node-pink-border)',
    tintVar: 'var(--ef-node-pink-tint)',
  },
  teal: {
    key: 'teal',
    labelVi: 'Xanh ngọc',
    borderVar: 'var(--ef-node-teal-border)',
    tintVar: 'var(--ef-node-teal-tint)',
  },
  indigo: {
    key: 'indigo',
    labelVi: 'Xanh chàm',
    borderVar: 'var(--ef-node-indigo-border)',
    tintVar: 'var(--ef-node-indigo-tint)',
  },
};

export const NODE_COLOR_LIST: NodeColorMeta[] = Object.values(NODE_COLOR_TOKENS);

export const NODE_STATUS_META: Record<
  NodeStatus,
  { labelVi: string; shortVi: string }
> = {
  not_started: { labelVi: 'Chưa bắt đầu', shortVi: 'Chưa học' },
  in_progress: { labelVi: 'Đang thực hiện', shortVi: 'Đang học' },
  completed: { labelVi: 'Hoàn thành', shortVi: 'Hoàn thành' },
  blocked: { labelVi: 'Bị chặn', shortVi: 'Bị chặn' },
  on_hold: { labelVi: 'Tạm hoãn', shortVi: 'Tạm hoãn' },
};

export const DEFAULT_PRIORITIES: PriorityDefinition[] = [
  {
    code: 'S',
    label: 'S-tier',
    description: 'Bắt buộc',
    colorToken: 'var(--ef-tier-s)',
    order: 0,
  },
  {
    code: 'A',
    label: 'A-tier',
    description: 'Quan trọng',
    colorToken: 'var(--ef-tier-a)',
    order: 1,
  },
  {
    code: 'B',
    label: 'B-tier',
    description: 'Bổ trợ',
    colorToken: 'var(--ef-tier-b)',
    order: 2,
  },
  {
    code: 'C',
    label: 'C-tier',
    description: 'Tùy chọn',
    colorToken: 'var(--ef-tier-c)',
    order: 3,
  },
];

export const CURATED_ICON_NAMES = [
  'BookOpen',
  'Sigma',
  'Calculator',
  'BarChart3',
  'Target',
  'TrendingUp',
  'Cpu',
  'Brain',
  'ShieldCheck',
  'Sparkles',
  'Network',
  'Layers',
  'Code2',
  'Terminal',
  'Database',
  'Compass',
  'Flag',
  'Lightbulb',
  'GraduationCap',
  'Languages',
  'Rocket',
  'Puzzle',
  'GitBranch',
  'CheckCircle2',
] as const;

export type CuratedIconName = (typeof CURATED_ICON_NAMES)[number];

export const DEFAULT_APP_SETTINGS: AppSettings = {
  theme: 'ugreen-purple',
  accentPreset: 'magenta-pink',
  uiScale: 100,
  fontSize: 14,
  compactMode: false,
  canvasGrid: true,
  showMinimap: true,
  edgeStyle: 'smoothstep',
  reduceMotion: false,
  autoSave: true,
  autoBackup: true,
  language: 'vi',
  sidebarCollapsed: false,
  inspectorWidth: 430,
};
