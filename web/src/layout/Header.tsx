import { useState, useEffect } from "react";
import { useMatch } from "react-router-dom";
import { Menu, Moon, Sun, Server, Cpu, Wifi, WifiOff, Layers } from "lucide-react";
import { useComfyUI } from "@/hooks/useComfyUI";
import { useHealth } from "@/hooks/useApi";
import { useSettingsStore } from "@/stores/settingsStore";
import { useJobStore } from "@/stores/jobStore";
import { cn } from "@/lib/utils";

interface HeaderProps {
  onOpenMenu: () => void;
  menuOpen: boolean;
}

export function Header({ onOpenMenu, menuOpen }: HeaderProps) {
  const comfyUI = useComfyUI();
  const health = useHealth();
  const darkMode = useSettingsStore((s) => s.darkMode);
  const toggleDarkMode = useSettingsStore((s) => s.toggleDarkMode);
  const wsConnected = useJobStore((s) => s.wsConnected);
  const currentStep = useJobStore((s) => s.currentStep);
  const stepLabel = typeof currentStep === "string" ? currentStep : "";

  const storyboardMatch = useMatch("/storyboard/:jobId");
  const charactersMatch = useMatch("/characters/:jobId");
  const sceneMatch = useMatch("/scene/:jobId/:sceneId");
  const onProjectPage = Boolean(storyboardMatch || charactersMatch || sceneMatch);

  const [time, setTime] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const comfyOnline = comfyUI.connected;
  const backendOnline = health.data?.status === "ok";

  return (
    <header className="relative z-20 flex h-16 shrink-0 items-center justify-between gap-3 border-b border-[var(--color-border)] bg-[var(--color-header)] px-4 shadow-[0_1px_0_rgba(255,255,255,0.02)] backdrop-blur-2xl sm:px-6">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={onOpenMenu}
          className="-ml-1 rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-900 dark:text-ink-300 dark:hover:bg-white/5 dark:hover:text-white lg:hidden"
          aria-label="打开导航菜单"
          aria-expanded={menuOpen}
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-sky-500 shadow-[0_0_8px_rgba(0,113,227,0.28)]" />
            <div className="truncate text-sm font-medium text-gray-800 dark:text-ink-100">
              {stepLabel || "创作工作台"}
            </div>
          </div>
          <div className="mt-0.5 hidden text-[10px] tracking-wide text-gray-400 dark:text-ink-500 sm:block">
            {stepLabel ? "当前生成步骤" : "LuminaForge Studio"}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-1 sm:gap-2">
        <div
          className="hidden items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)]/80 px-3 py-1.5 text-xs shadow-sm sm:flex"
          title={comfyUI.url || "ComfyUI 服务"}
        >
          <Server className={cn("h-3.5 w-3.5", comfyOnline ? "text-emerald-500" : "text-red-500")} />
          <span className="text-gray-600 dark:text-ink-300">
            ComfyUI <span className={comfyOnline ? "text-emerald-500" : "text-red-500"}>{comfyOnline ? "在线" : comfyUI.isLoading ? "连接中" : "离线"}</span>
          </span>
          {comfyUI.totalQueue > 0 && (
            <span className="rounded-full bg-amber-500/10 px-1.5 text-[10px] text-amber-500">{comfyUI.totalQueue}</span>
          )}
        </div>

        <div className="hidden items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)]/80 px-3 py-1.5 text-xs shadow-sm md:flex">
          <Cpu className={cn("h-3.5 w-3.5", backendOnline ? "text-emerald-500" : "text-red-500")} />
          <span className="text-gray-600 dark:text-ink-300">后端 {backendOnline ? "正常" : health.isLoading ? "连接中" : "异常"}</span>
        </div>

        <div className="hidden items-center gap-2 rounded-full border border-[var(--color-border)] bg-[var(--color-surface-elevated)]/80 px-3 py-1.5 text-xs shadow-sm xl:flex">
          {onProjectPage ? (
            wsConnected ? <Wifi className="h-3.5 w-3.5 text-emerald-500" /> : <WifiOff className="h-3.5 w-3.5 text-red-500" />
          ) : (
            <Layers className="h-3.5 w-3.5 text-gray-400" />
          )}
          <span className="text-gray-600 dark:text-ink-300">
            {onProjectPage ? `WS ${wsConnected ? "已连接" : "未连接"}` : "未选择项目"}
          </span>
        </div>

        <time className="hidden px-2 text-xs tabular-nums text-gray-400 dark:text-ink-500 lg:block" dateTime={time.toISOString()}>
          {time.toLocaleTimeString("zh-CN", { hour12: false })}
        </time>

        <div className="mx-1 hidden h-5 w-px bg-[var(--color-border)] sm:block" />

        <button
          type="button"
          onClick={toggleDarkMode}
          className="rounded-xl border border-transparent p-2 text-gray-500 transition-all hover:border-[var(--color-border)] hover:bg-[var(--color-surface-elevated)] hover:text-gray-900 dark:text-ink-300 dark:hover:text-white"
          title={darkMode ? "切换亮色" : "切换暗色"}
          aria-label={darkMode ? "切换亮色主题" : "切换暗色主题"}
        >
          {darkMode ? <Sun className="h-[18px] w-[18px] text-gold-400" /> : <Moon className="h-[18px] w-[18px]" />}
        </button>
      </div>
    </header>
  );
}
