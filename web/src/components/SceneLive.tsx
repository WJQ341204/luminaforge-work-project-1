import { AlertTriangle, Check, Film, Image as ImageIcon, Loader2, Volume2, Video, X } from "lucide-react";
import type { Scene } from "@/lib/types";
import { cn, getCloudStatusText, isSceneActive } from "@/lib/utils";

type StageState = "done" | "active" | "error" | "pending";

const STAGES = [
  { key: "image", label: "图片", icon: ImageIcon },
  { key: "video", label: "视频", icon: Video },
  { key: "audio", label: "配音", icon: Volume2 },
  { key: "final", label: "成片", icon: Film },
] as const;

function stageStates(scene: Scene): StageState[] {
  const st = scene.status;
  const imageReached =
    !!scene.image_path ||
    ["generating_vid", "video_done", "generating_tts", "generating_tts_smart", "audio_done", "done", "completed"].includes(st);
  const videoReached =
    !!scene.video_path ||
    ["generating_tts", "generating_tts_smart", "audio_done", "done", "completed"].includes(st);
  const audioReached = !!scene.audio_path || st === "done" || st === "completed";
  const finalReached = st === "done" || st === "completed";
  const reached = [imageReached, videoReached, audioReached, finalReached];

  let activeIdx = -1;
  if (st === "generating_img") activeIdx = 0;
  else if (st === "generating_vid" || st === "image_done") activeIdx = 1;
  else if (st === "generating_tts" || st === "generating_tts_smart" || st === "video_done") activeIdx = 2;
  else if (st === "audio_done") activeIdx = 3;
  else if (st === "generating") activeIdx = scene.image_path ? 1 : 0;
  if (st === "error") {
    activeIdx = reached.findIndex((r) => !r);
    if (activeIdx === -1) activeIdx = 3;
  }

  return STAGES.map((_, i) => {
    if (st === "done" || st === "completed") return "done";
    if (st === "skipped") return "pending";
    if (st === "error" && i === activeIdx) return "error";
    if (reached[i]) return "done";
    if (i === activeIdx) return "active";
    return "pending";
  });
}

export function SceneStageTimeline({ scene, className }: { scene: Scene; className?: string }) {
  const states = stageStates(scene);
  return (
    <div className={cn("flex items-center gap-1", className)} aria-label="生成阶段">
      {STAGES.map((stage, i) => {
        const state = states[i];
        const Icon = stage.icon;
        return (
          <div key={stage.key} className="flex items-center gap-1">
            {i > 0 && (
              <div
                className={cn(
                  "h-px w-3 sm:w-5",
                  states[i - 1] === "done" ? "bg-emerald-400" : "bg-gray-200 dark:bg-white/10"
                )}
              />
            )}
            <div
              className={cn(
                "flex items-center gap-1 rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                state === "done" && "bg-emerald-50 text-emerald-600 dark:bg-emerald-900/20 dark:text-emerald-400",
                state === "active" && "bg-amber-50 text-amber-600 dark:bg-amber-900/20 dark:text-amber-400",
                state === "error" && "bg-red-50 text-red-600 dark:bg-red-900/20 dark:text-red-400",
                state === "pending" && "bg-gray-50 text-gray-400 dark:bg-white/5 dark:text-ink-500"
              )}
              title={`${stage.label}: ${state === "done" ? "完成" : state === "active" ? "进行中" : state === "error" ? "失败" : "等待"}`}
            >
              {state === "done" ? (
                <Check className="h-3 w-3" />
              ) : state === "active" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : state === "error" ? (
                <X className="h-3 w-3" />
              ) : (
                <Icon className="h-3 w-3" />
              )}
              <span className="hidden sm:inline">{stage.label}</span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SceneProgressBar({ scene }: { scene: Scene }) {
  const active = isSceneActive(scene.status);
  const cloudRunning = ["queued", "running", "processing", "quoting", "submitting"].includes(
    (scene.xingchuang_status || "").toLowerCase()
  );
  if (!active && !cloudRunning) return null;
  const pct = Math.max(0, Math.min(1, scene.comfyui_progress || 0));
  const indeterminate = cloudRunning && pct <= 0;
  return (
    <div className="space-y-1">
      <div
        className="h-1.5 w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/5"
        role="progressbar"
        aria-valuenow={indeterminate ? undefined : Math.round(pct * 100)}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`分镜 ${scene.id} 生成进度`}
      >
        <div
          className={cn(
            "h-full rounded-full bg-gradient-to-r from-amber-500 to-gold-300 transition-all",
            indeterminate && "w-1/3 animate-pulse"
          )}
          style={indeterminate ? undefined : { width: `${Math.round(pct * 100)}%` }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] text-gray-400">
        <span>{cloudRunning ? getCloudStatusText(scene.xingchuang_status) : "本地引擎渲染中"}</span>
        {!indeterminate && pct > 0 && <span>{Math.round(pct * 100)}%</span>}
      </div>
    </div>
  );
}

export function CloudBadge({ scene }: { scene: Scene }) {
  const isCloud =
    (scene.video_mode_used || "").startsWith("xingchuang") || !!scene.xingchuang_status;
  if (!isCloud) return null;
  const status = (scene.xingchuang_status || "").toLowerCase();
  const failed = status === "failed" || status === "cancelled" || status === "canceled";
  const done = status === "succeeded";
  return (
    <span
      className={cn(
        "badge whitespace-nowrap",
        failed ? "badge-error" : done ? "badge-success" : "badge-info"
      )}
    >
      星创工坊 · {getCloudStatusText(scene.xingchuang_status)}
      {(scene.xingchuang_credits || 0) > 0 && ` · ${scene.xingchuang_credits} 积分`}
    </span>
  );
}

export function ProviderAlert({
  message,
  className,
}: {
  message?: string | null;
  className?: string;
}) {
  if (!message) return null;
  return (
    <div
      className={cn(
        "flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700 dark:border-amber-900/40 dark:bg-amber-900/20 dark:text-amber-300",
        className
      )}
      role="alert"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
      <div className="space-y-0.5">
        <p className="font-medium">星创工坊云端接口不可用</p>
        <p className="opacity-90">{message}</p>
        <p className="opacity-75">请在后台配置新版 API Key 与接口地址后重试；本地引擎仍可作为兜底。</p>
      </div>
    </div>
  );
}