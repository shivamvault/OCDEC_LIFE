import React from 'react';
import {
  Award,
  BookOpen,
  Briefcase,
  CheckSquare,
  Compass,
  Cpu,
  Dumbbell,
  FileCheck,
  Flag,
  Folder,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Library,
  Lightbulb,
  MapPin,
  MessageCircle,
  Moon,
  Palette,
  PenTool,
  PieChart,
  Plane,
  Rocket,
  Send,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';

const ICON_MAP: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  Award,
  BookOpen,
  Briefcase,
  CheckSquare,
  Compass,
  Cpu,
  Dumbbell,
  FileCheck,
  Flag,
  Folder,
  GraduationCap,
  Heart,
  HeartPulse,
  Home,
  Library,
  Lightbulb,
  MapPin,
  MessageCircle,
  Moon,
  Palette,
  PenTool,
  PieChart,
  Plane,
  Rocket,
  Send,
  Sparkles,
  Star,
  Target,
  TrendingUp,
  Users,
  Wallet,
};

export const AVAILABLE_ICON_NAMES = Object.keys(ICON_MAP);

export function IconRenderer({
  name,
  className = 'w-4 h-4',
  style,
}: {
  name: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const IconComp = ICON_MAP[name] ?? Folder;
  return <IconComp className={className} style={style} />;
}
