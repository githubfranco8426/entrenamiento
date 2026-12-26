import {
  LayoutDashboardIcon,
  CalendarDaysIcon,
  ClipboardListIcon,
  CalendarRangeIcon,
  SparklesIcon,
  SettingsIcon,
  LineChartIcon,
  UsersIcon,
  UtensilsIcon,
  ActivityIcon,
  type LucideIcon,
} from "lucide-react";

export interface NavLink {
  href: string;
  label: string;
  icon: LucideIcon;
}

export const NAV_LINKS: NavLink[] = [
  { href: "/dashboard", label: "Hoy", icon: LayoutDashboardIcon },
  { href: "/calendar", label: "Calendario", icon: CalendarDaysIcon },
  { href: "/routines", label: "Entrenar", icon: ClipboardListIcon },
  { href: "/correctivos", label: "Correctivos", icon: ActivityIcon },
  { href: "/program", label: "Plan", icon: CalendarRangeIcon },
  { href: "/data", label: "Progreso", icon: LineChartIcon },
  { href: "/nutricion", label: "Nutrición", icon: UtensilsIcon },
  { href: "/ai", label: "Propuestas de la IA", icon: SparklesIcon },
  { href: "/coach", label: "Coach", icon: UsersIcon },
  { href: "/settings", label: "Ajustes", icon: SettingsIcon },
];
