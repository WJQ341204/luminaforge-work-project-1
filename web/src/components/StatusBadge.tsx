import { CheckCircle2, Clock3, Circle, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

const jobStatuses: Record<string, { label: string; className: string; icon: typeof Circle }> = {
  complete: { label: "已完成", className: "badge-success", icon: CheckCircle2 },
  completed: { label: "已完成", className: "badge-success", icon: CheckCircle2 },
  done: { label: "已完成", className: "badge-success", icon: CheckCircle2 },
  running: { label: "进行中", className: "badge-warning", icon: Clock3 },
  generating: { label: "进行中", className: "badge-warning", icon: Clock3 },
  generating_img: { label: "图片生成中", className: "badge-warning", icon: Clock3 },
  generating_vid: { label: "视频生成中", className: "badge-warning", icon: Clock3 },
  generating_video: { label: "视频生成中", className: "badge-warning", icon: Clock3 },
  generating_tts: { label: "配音中", className: "badge-warning", icon: Clock3 },
  storyboard: { label: "分镜分析中", className: "badge-warning", icon: Clock3 },
  qa_testing: { label: "质检中", className: "badge-warning", icon: Clock3 },
  error: { label: "失败", className: "badge-error", icon: XCircle },
  failed: { label: "失败", className: "badge-error", icon: XCircle },
  interrupted: { label: "已中断", className: "badge-error", icon: XCircle },
  pending: { label: "等待中", className: "badge-info", icon: Circle },
};

export function StatusBadge({ status, className }: { status: string; className?: string }) {
  const config = jobStatuses[status] || {
    label: status || "未知",
    className: "badge-info",
    icon: Circle,
  };
  const Icon = config.icon;

  return (
    <span className={cn("badge whitespace-nowrap", config.className, className)}>
      <Icon className="mr-1 h-3 w-3" />
      {config.label}
    </span>
  );
}
