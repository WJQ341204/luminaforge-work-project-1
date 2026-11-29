import type { ComponentType, ReactNode } from "react";
import { AlertCircle, ArrowRight, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

interface PageHeaderProps {
  eyebrow?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  className?: string;
}

export function PageHeader({
  eyebrow,
  title,
  description,
  actions,
  className,
}: PageHeaderProps) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-2 flex items-center gap-2 text-[11px] font-semibold tracking-[0.18em] text-gold-600 dark:text-gold-400">
            <span className="h-px w-5 bg-current" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-2xl font-semibold tracking-tight text-gray-950 dark:text-white sm:text-[28px]">
          {title}
        </h1>
        {description && (
          <p className="mt-1.5 max-w-2xl text-sm leading-6 text-gray-500 dark:text-ink-400">
            {description}
          </p>
        )}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

interface EmptyStateProps {
  icon: ComponentType<{ className?: string }>;
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
}

export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("card flex min-h-72 flex-col items-center justify-center px-6 py-12 text-center", className)}>
      <div className="relative mb-5">
        <div className="absolute inset-0 scale-150 rounded-full bg-gold-400/10 blur-2xl" />
        <div className="relative flex h-16 w-16 items-center justify-center rounded-2xl border border-gold-500/20 bg-gold-500/10 text-gold-600 dark:text-gold-400">
          <Icon className="h-7 w-7" />
        </div>
      </div>
      <h3 className="text-base font-semibold text-gray-900 dark:text-ink-50">{title}</h3>
      <p className="mt-2 max-w-md text-sm leading-6 text-gray-500 dark:text-ink-400">{description}</p>
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function LoadingState({ label = "正在加载工作台数据" }: { label?: string }) {
  return (
    <div className="flex min-h-64 items-center justify-center" role="status" aria-live="polite">
      <div className="flex items-center gap-3 text-sm text-gray-500 dark:text-ink-400">
        <Loader2 className="h-5 w-5 animate-spin text-gold-500" />
        {label}
      </div>
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message?: string; onRetry?: () => void }) {
  return (
    <div className="card flex min-h-56 flex-col items-center justify-center px-6 py-10 text-center" role="alert">
      <AlertCircle className="mb-3 h-8 w-8 text-red-500" />
      <h3 className="font-semibold text-gray-900 dark:text-ink-50">暂时无法加载</h3>
      <p className="mt-2 max-w-md text-sm text-gray-500 dark:text-ink-400">
        {message || "请检查本地服务是否正常运行，然后重试。"}
      </p>
      {onRetry && (
        <button onClick={onRetry} className="btn-secondary mt-5">
          重新加载 <ArrowRight className="h-4 w-4" />
        </button>
      )}
    </div>
  );
}
