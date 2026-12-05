import { LayoutDashboard, ScanLine, Settings, UserPlus, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: LucideIcon;
}

export const navItems: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", shortLabel: "Home", icon: LayoutDashboard },
  { href: "/patients", label: "Patient Register", shortLabel: "Patients", icon: Users },
  { href: "/scan", label: "Scan Report", shortLabel: "Scan", icon: ScanLine },
  { href: "/register", label: "Register Patient", shortLabel: "Register", icon: UserPlus },
  { href: "/settings", label: "Settings", shortLabel: "Settings", icon: Settings },
];
