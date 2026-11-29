import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function mediaUrl(path: string) {
  if (!path || path.startsWith("/api/") || /^https?:\/\//i.test(path)) return path;
  const segments = path.replace(/\\/g, "/").split("/").filter(Boolean);
  return `/api/media/${segments.map(encodeURIComponent).join("/")}`;
}

export function formatTime(seconds: number): string {
  if (seconds < 1) return "0s";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return m > 0 ? `${m}m${s}s` : `${s}s`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function getSceneStatusColor(status: string): string {
  const map: Record<string, string> = {
    pending: "badge-info",
    generating: "badge-warning",
    generating_img: "badge-warning",
    generating_vid: "badge-warning",
    generating_tts: "badge-warning",
    generating_tts_smart: "badge-warning",
    image_done: "badge-info",
    video_done: "badge-info",
    audio_done: "badge-info",
    done: "badge-success",
    completed: "badge-success",
    error: "badge-error",
    skipped: "badge-warning",
  };
  return map[status] || "badge-info";
}

export function getSceneStatusText(status: string): string {
  const map: Record<string, string> = {
    pending: "等待中",
    generating: "生成中",
    generating_img: "图片生成中",
    generating_vid: "视频生成中",
    generating_tts: "配音中",
    generating_tts_smart: "智能配音中",
    image_done: "图片完成",
    video_done: "视频完成",
    audio_done: "音频完成",
    done: "已完成",
    completed: "已完成",
    error: "错误",
    skipped: "已跳过",
  };
  return map[status] || status;
}

export function isSceneTerminal(status: string): boolean {
  return status === "done" || status === "completed" || status === "error" || status === "skipped";
}

export function isSceneActive(status: string): boolean {
  return (
    status === "generating" ||
    status === "generating_img" ||
    status === "generating_vid" ||
    status === "generating_tts" ||
    status === "generating_tts_smart"
  );
}

export function getCloudStatusText(status?: string): string {
  const map: Record<string, string> = {
    quoting: "报价中",
    quoted: "已报价",
    submitting: "提交中",
    queued: "排队中",
    running: "云端生成中",
    processing: "云端生成中",
    succeeded: "云端完成",
    failed: "云端失败",
    cancelled: "已取消",
    canceled: "已取消",
  };
  return map[(status || "").toLowerCase()] || status || "等待中";
}
