import { Link, NavLink } from "react-router-dom";
import {
  LayoutDashboard,
  FilePlus2,
  Film,
  Users,
  ListTodo,
  Settings,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  X,
} from "lucide-react";
import { useSettingsStore } from "@/stores/settingsStore";
import { cn } from "@/lib/utils";

const navItems = [
  { to: "/", icon: LayoutDashboard, label: "仪表盘", hint: "总览" },
  { to: "/create", icon: FilePlus2, label: "创建项目", hint: "新建" },
  { to: "/storyboard", icon: Film, label: "分镜编辑", hint: "剪辑" },
  { to: "/characters", icon: Users, label: "角色配音", hint: "声音" },
  { to: "/tasks", icon: ListTodo, label: "任务管理", hint: "队列" },
  { to: "/settings", icon: Settings, label: "设置", hint: "配置" },
];

interface SidebarProps {
  mobileOpen: boolean;
  onNavigate: () => void;
}

export function Sidebar({ mobileOpen, onNavigate }: SidebarProps) {
  const collapsed = useSettingsStore((s) => s.sidebarCollapsed);
  const toggleSidebar = useSettingsStore((s) => s.toggleSidebar);

  return (
    <aside
      aria-label="主导航"
      className={cn(
        "fixed left-0 top-0 z-40 flex h-dvh w-[272px] flex-col border-r border-[var(--color-border)] bg-[var(--color-sidebar)] shadow-2xl shadow-black/5 transition-[width,transform] duration-300 lg:w-64 dark:shadow-black/20",
        collapsed && "lg:w-16",
        mobileOpen ? "visible translate-x-0" : "invisible -translate-x-full lg:visible lg:translate-x-0"
      )}
    >
      <div
        className={cn(
          "flex h-16 shrink-0 items-center gap-3 border-b border-[var(--color-border)] px-4",
          collapsed && !mobileOpen && "lg:px-2"
        )}
      >
        <Link
          to="/"
          onClick={onNavigate}
          className="flex min-w-0 items-center gap-3 rounded-xl"
          aria-label="LuminaForge 仪表盘"
        >
          <div
            className={cn(
              "flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--color-border)] bg-white",
              !collapsed || mobileOpen ? "h-11 w-[132px]" : "h-8 w-12"
            )}
          >
            <img
              src="/images/lumiast-logo.webp"
              alt="LUMIAST"
              className="h-full w-full object-contain"
            />
          </div>
        </Link>
        <button
          type="button"
          onClick={onNavigate}
          className="ml-auto rounded-lg p-1.5 text-gray-400 hover:bg-white/5 hover:text-white lg:hidden"
          aria-label="关闭导航菜单"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <div className="px-3 pb-2 pt-5">
        {(!collapsed || mobileOpen) && (
          <p className="px-3 text-[10px] font-semibold uppercase tracking-[0.2em] text-gray-400 dark:text-ink-500">
            Workspace
          </p>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-1 overflow-y-auto px-3 py-2">
        {navItems.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === "/"}
            onClick={onNavigate}
            title={collapsed && !mobileOpen ? item.label : undefined}
            className={({ isActive }) =>
              cn(
                "group relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm transition-all",
                collapsed && !mobileOpen && "lg:justify-center lg:px-0",
                isActive
                  ? "bg-gradient-to-r from-sky-500/12 via-sky-500/[0.06] to-transparent font-medium text-sky-700 shadow-[inset_0_0_0_1px_rgba(0,113,227,0.08)] dark:text-sky-300"
                  : "text-gray-600 hover:bg-gray-100 hover:text-gray-950 dark:text-ink-300 dark:hover:bg-white/[0.045] dark:hover:text-white"
              )
            }
          >
            {({ isActive }) => (
              <>
                {isActive && (
                  <span className="absolute -left-3 h-5 w-0.5 rounded-r bg-gold-400" />
                )}
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors",
                    isActive
                      ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                      : "text-gray-400 group-hover:bg-white/60 group-hover:text-current dark:text-ink-500 dark:group-hover:bg-white/5"
                  )}
                >
                  <item.icon className="h-[18px] w-[18px]" strokeWidth={isActive ? 2.2 : 1.8} />
                </span>
                {(!collapsed || mobileOpen) && (
                  <>
                    <span className="truncate">{item.label}</span>
                    <span className="ml-auto text-[10px] text-gray-400 dark:text-ink-600">{item.hint}</span>
                  </>
                )}
              </>
            )}
          </NavLink>
        ))}
      </nav>

      {(!collapsed || mobileOpen) && (
        <div className="relative m-3 overflow-hidden rounded-2xl border border-gold-500/15 bg-gradient-to-br from-gold-500/[0.09] to-transparent p-3.5">
          <div className="absolute -right-8 -top-8 h-20 w-20 rounded-full bg-gold-400/10 blur-2xl" />
          <div className="relative flex items-center gap-2 text-xs font-medium text-gray-700 dark:text-ink-200">
            <Sparkles className="h-3.5 w-3.5 text-gold-500" />
            AI 视频创作工作台
          </div>
          <p className="relative mt-1.5 text-[11px] leading-5 text-gray-400 dark:text-ink-500">
            文本 · 分镜 · 影像 · 声音
          </p>
        </div>
      )}

      <button
        type="button"
        onClick={toggleSidebar}
        className="absolute -right-3 top-1/2 hidden h-6 w-6 -translate-y-1/2 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)] text-gray-400 shadow-lg transition-colors hover:text-gold-500 lg:flex"
        aria-label={collapsed ? "展开侧栏" : "收起侧栏"}
        title={collapsed ? "展开侧栏" : "收起侧栏"}
      >
        {collapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
      </button>
    </aside>
  );
}
