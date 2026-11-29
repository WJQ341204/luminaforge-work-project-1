import { AlertCircle, CheckCircle2, Info, TriangleAlert, X } from "lucide-react";
import { useToastStore, type ToastType } from "../stores/toastStore";
import { cn } from "../lib/utils";

const typeStyles: Record<ToastType, { className: string; icon: typeof Info }> = {
  success: { className: "text-emerald-500", icon: CheckCircle2 },
  info: { className: "text-sky-400", icon: Info },
  warning: { className: "text-amber-400", icon: TriangleAlert },
  error: { className: "text-red-400", icon: AlertCircle },
};

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div className="pointer-events-none fixed right-4 top-4 z-[9999] flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2 sm:right-6 sm:top-6">
      {toasts.map((item) => {
        const style = typeStyles[item.type];
        const Icon = style.icon;
        return (
          <div
            key={item.id}
            role={item.type === "error" ? "alert" : "status"}
            aria-live={item.type === "error" ? "assertive" : "polite"}
            className="pointer-events-auto flex animate-slide-up items-start gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] px-4 py-3 shadow-2xl backdrop-blur-xl"
          >
            <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", style.className)} />
            <span className="min-w-0 flex-1 text-sm leading-5 text-[var(--color-text)]">{item.message}</span>
            <button
              onClick={() => dismiss(item.id)}
              className="-mr-1 -mt-1 rounded-md p-1 text-gray-400 transition-colors hover:bg-white/5 hover:text-white"
              aria-label="关闭通知"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
