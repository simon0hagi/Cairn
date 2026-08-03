//
//  icons.tsx
//  Cairn
//
//  SF Symbols gibt es unter Windows nicht. Die Zuordnung liegt deshalb an
//  einer Stelle: jede Rolle, jede Facettenart und jede Handlung bekommt ihr
//  Glyph, der Rest der Oberfläche fragt nur nach dem Namen.
//

import {
  BadgeCheck,
  BookMarked,
  BookOpen,
  BookOpenText,
  Boxes,
  Braces,
  Calendar,
  CalendarDays,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  ClipboardPen,
  Clock,
  Code,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  FileWarning,
  Flag,
  Folder,
  GraduationCap,
  Inbox,
  Keyboard,
  Layers,
  LayoutGrid,
  List,
  Lock,
  Maximize,
  Maximize2,
  Minimize2,
  MapPin,
  Package,
  PanelRight,
  PenLine,
  PenTool,
  Quote,
  RefreshCw,
  Scan,
  Search,
  Sigma,
  Sparkles,
  Star,
  TrendingUp,
  TriangleAlert,
  WalletCards,
  Wrench,
  X,
  ZoomIn,
  ZoomOut
} from 'lucide-react'
import type { ComponentType } from 'react'

import type { FacetKind } from '@shared/facet'
import type { Role } from '@shared/role'

export interface IconProps {
  size?: number | string
  strokeWidth?: number | string
  className?: string
  'aria-hidden'?: boolean
}

export type IconComponent = ComponentType<IconProps>

const roleIcons: Record<Role, IconComponent> = {
  lecture: Layers,
  exercise: ClipboardPen,
  notebook: Braces,
  studyday: CalendarDays,
  mockexam: GraduationCap,
  reference: Sigma,
  flashcards: WalletCards,
  doctrine: BookMarked,
  journal: TrendingUp,
  toolchain: Wrench,
  other: File
}

const facetIcons: Record<FacetKind, IconComponent> = {
  primary: FileText,
  solution: BadgeCheck,
  correction: PenLine,
  explanation: BookOpenText,
  annotated: PenTool,
  source: Code
}

export function roleIcon(role: Role): IconComponent {
  return roleIcons[role]
}

export function facetIcon(kind: FacetKind): IconComponent {
  return facetIcons[kind]
}

export {
  BadgeCheck,
  BookOpen,
  Boxes,
  Braces,
  Calendar,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  CircleCheck,
  Clock,
  Copy,
  Crosshair,
  ExternalLink,
  Eye,
  EyeOff,
  File,
  FileText,
  FileWarning,
  Flag,
  Folder,
  Inbox,
  Keyboard,
  LayoutGrid,
  List,
  Lock,
  MapPin,
  Maximize,
  Maximize2,
  Minimize2,
  Package,
  PanelRight,
  Quote,
  RefreshCw,
  Scan,
  Search,
  Sparkles,
  Star,
  TriangleAlert,
  X,
  ZoomIn,
  ZoomOut
}
