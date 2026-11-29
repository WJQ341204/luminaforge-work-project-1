import { Component, type ReactNode } from "react";
import { AlertTriangle, Home, RefreshCw } from "lucide-react";

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
  hasError: boolean;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null, hasError: false };

  static getDerivedStateFromError(error: Error): State {
    return { error, hasError: true };
  }

  componentDidCatch(error: Error, info: unknown) {
    console.error("[ErrorBoundary] 渲染异常:", error, info);
  }

  handleReload = () => window.location.reload();

  handleGoHome = () => {
    window.location.href = "/";
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <main className="flex min-h-dvh items-center justify-center bg-[var(--color-bg)] p-4 text-[var(--color-text)] sm:p-8">
        <div className="card w-full max-w-2xl p-6 sm:p-10">
          <div className="mb-6 flex h-12 w-12 items-center justify-center rounded-xl bg-red-500/10 text-red-500">
            <AlertTriangle className="h-6 w-6" />
          </div>
          <p className="text-[11px] font-semibold tracking-[0.18em] text-gold-600 dark:text-gold-400">SYSTEM NOTICE</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">界面暂时无法渲染</h1>
          <p className="mt-3 text-sm leading-6 text-gray-500 dark:text-ink-400">
            创作数据未被删除。请刷新页面重新加载工作台；如果问题持续出现，请回到仪表盘重试。
          </p>
          <div className="mt-6 max-h-52 overflow-auto rounded-xl border border-red-500/20 bg-red-500/5 p-4">
            <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-5 text-red-500 dark:text-red-300">
              {this.state.error?.message || String(this.state.error)}
            </pre>
          </div>
          <div className="mt-7 flex flex-col gap-2 sm:flex-row">
            <button onClick={this.handleReload} className="btn-primary">
              <RefreshCw className="h-4 w-4" /> 刷新页面
            </button>
            <button onClick={this.handleGoHome} className="btn-secondary">
              <Home className="h-4 w-4" /> 回到首页
            </button>
          </div>
        </div>
      </main>
    );
  }
}
