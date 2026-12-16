"use client";

import { ProfileAvatar } from "./ProfileAvatar";
import { ThemeToggle } from "./ThemeToggle";
import { useEffect } from "react";
import { Brand } from "./Brand";
import { usePathname } from "next/navigation";
import {
  ArchiveX,
  BarChart3,
  BellRing,
  BookOpen,
  History,
  Home,
  Layers3,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
} from "lucide-react";
import { useMediaStore } from "@/store/mediaStore";

const ROUTE_CONFIG: Record<
  string,
  {
    eyebrow: string;
    title: string;
    icon: React.ElementType;
  }
> = {
  "/novels": { eyebrow: "The reading room", title: "Novels", icon: BookOpen },
  "/bookmarks": { eyebrow: "Words worth keeping", title: "Saved passages", icon: BookOpen },
  "/home": {
    eyebrow: "The story continues",
    title: "Home",
    icon: Home,
  },
  "/library": {
    eyebrow: "All Saved Titles",
    title: "Library",
    icon: BookOpen,
  },
  "/updates": {
    eyebrow: "Inbox & New Releases",
    title: "Updates",
    icon: BellRing,
  },
  "/droppedyard": {
    eyebrow: "Paused & Dropped Stories",
    title: "Droppedyard",
    icon: ArchiveX,
  },
  "/shelves": {
    eyebrow: "Curated Collections",
    title: "Shelves",
    icon: Layers3,
  },
  "/analytics": {
    eyebrow: "Personal Insights & Trends",
    title: "Analytics",
    icon: BarChart3,
  },
  "/cron-history": {
    eyebrow: "Automation & Tracker Health",
    title: "Cron History",
    icon: History,
  },
};

export function TopBar({
  setMobileOpen,
  sidebarCollapsed,
  onToggleSidebar,
}: {
  setMobileOpen: (value: boolean) => void;
  sidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}) {
  const pathname = usePathname();
  const openModal = useMediaStore((state) => state.openModal);
  const openSettings = useMediaStore((state) => state.openSettings);
  const username = useMediaStore((state) => state.username);

  const routeInfo =
    ROUTE_CONFIG[pathname] ||
    (pathname.startsWith("/novels/")
      ? { eyebrow: "The reading room", title: "Novel details", icon: BookOpen }
      : pathname.startsWith("/admin/novels/")
        ? { eyebrow: "The publishing desk", title: "Upload novel", icon: BookOpen }
        : {
            eyebrow: "Chronicle",
            title: "Workspace",
            icon: Home,
          });
  const RouteIcon = routeInfo.icon;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "b") {
        e.preventDefault();
        onToggleSidebar?.();
        return;
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onToggleSidebar]);

  return (
    <header className="topbar app-topbar">
      <div className="topbar-left">
        <button
          className="mobile-nav-trigger"
          aria-label="Open navigation menu"
          onClick={() => setMobileOpen(true)}
        >
          <Menu size={20} />
        </button>

        {onToggleSidebar && (
          <button
            type="button"
            className="topbar-sidebar-toggle desktop-only"
            onClick={onToggleSidebar}
            aria-label={sidebarCollapsed ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
            title={sidebarCollapsed ? "Expand sidebar (⌘B)" : "Collapse sidebar (⌘B)"}
          >
            {sidebarCollapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
          </button>
        )}

        <div className="topbar-context-badge">
          <span className="topbar-brand-mark">
            <Brand compact />
          </span>
          <div className="topbar-route-icon-box">
            <RouteIcon size={18} />
          </div>
          <div className="topbar-copy">
            <span className="topbar-eyebrow">{routeInfo.eyebrow}</span>
            <h1 className="topbar-title">{routeInfo.title}</h1>
          </div>
        </div>
      </div>

      <div className="topbar-actions">
        <ThemeToggle />
        <button
          className="topbar-add-btn"
          onClick={() => openModal(null)}
          aria-label="Add new entry"
          title="Add a story"
        >
          <Plus size={18} strokeWidth={2.5} />
          <span className="topbar-add-label">Add new entry</span>
        </button>

        <button
          className="topbar-user-chip"
          onClick={openSettings}
          title={username ? `${username} (Settings)` : "Chronicle Profile"}
          aria-label="Open profile settings"
        >
          <div className="topbar-avatar">
            <ProfileAvatar />
          </div>
          <span className="topbar-user-status-dot" />
        </button>
      </div>
    </header>
  );
}
