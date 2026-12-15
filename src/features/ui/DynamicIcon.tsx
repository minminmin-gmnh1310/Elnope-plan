import React from 'react';
import {
  BarChart3,
  BookOpen,
  Brain,
  Calculator,
  CheckCircle2,
  Code2,
  Compass,
  Cpu,
  Database,
  Flag,
  GitBranch,
  GraduationCap,
  Languages,
  Layers,
  Lightbulb,
  Network,
  Puzzle,
  Rocket,
  ShieldCheck,
  Sigma,
  Sparkles,
  Target,
  Terminal,
  TrendingUp,
  type LucideProps,
} from 'lucide-react';

const ICON_COMPONENTS: Record<string, React.ComponentType<LucideProps>> = {
  BookOpen,
  Sigma,
  Calculator,
  BarChart3,
  Target,
  TrendingUp,
  Cpu,
  Brain,
  ShieldCheck,
  Sparkles,
  Network,
  Layers,
  Code2,
  Terminal,
  Database,
  Compass,
  Flag,
  Lightbulb,
  GraduationCap,
  Languages,
  Rocket,
  Puzzle,
  GitBranch,
  CheckCircle2,
};

interface DynamicIconProps extends LucideProps {
  name: string;
}

export const DynamicIcon: React.FC<DynamicIconProps> = React.memo(
  ({ name, ...props }) => {
    const Comp = ICON_COMPONENTS[name] ?? BookOpen;
    return <Comp {...props} />;
  }
);

DynamicIcon.displayName = 'DynamicIcon';
