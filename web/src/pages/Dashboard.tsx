import { useNavigate } from "react-router-dom";
import { useRef } from "react";
import {
  ArrowRight,
  Archive,
  CheckCircle2,
  Clock3,
  Cpu,
  Download,
  Film,
  HardDrive,
  Layers3,
  Plus,
  Server,
  Sparkles,
  Upload,
} from "lucide-react";
import { useJobs, useHealth, useComfyUIModels } from "@/hooks/useApi";
import { useComfyUI } from "@/hooks/useComfyUI";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";
import { api } from "@/lib/api";
import { cn, mediaUrl } from "@/lib/utils";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";

export function Dashboard() {
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const jobsQuery = useJobs();
  const health = useHealth();
  const comfyUI = useComfyUI();
  const modelsQuery = useComfyUIModels();
  const setCurrentJob = useProjectStore((s) => s.setCurrentJob);
  const show = useToastStore((s) => s.show);

  const jobs = jobsQuery.data?.jobs || [];
  const recentJobs = jobs.slice(0, 6);
  const completedCount = jobs.filter((job) => job.status === "complete" || job.status === "completed").length;
  const runningCount = jobs.filter((job) => job.status === "running" || job.status === "generating").length;

  const handleImport = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const result = await api.importJob(file);
      show(`已导入项目: ${result.job_id}`, "success");
      jobsQuery.refetch();
    } catch (error) {
      show(`导入失败: ${error instanceof Error ? error.message : String(error)}`, "error");
    } finally {
      event.target.value = "";
    }
  };

  const handleArchive = async () => {
    if (!confirm("确定归档 30 天未更新的项目？可在设置中恢复。")) return;
    try {
      const result = await api.archiveOldJobs(30);
      show(`已归档 ${result.count} 个项目`, "info");
      jobsQuery.refetch();
    } catch (error) {
      show(`归档失败: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const handleExport = async (jobId: string, title?: string) => {
    try {
      const result = await api.exportJob(jobId);
      const blob = new Blob([JSON.stringify(result, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `${title || jobId}.luminaforge.json`;
      link.click();
      URL.revokeObjectURL(url);
      show("项目已导出", "success");
    } catch (error) {
      show(`导出失败: ${error instanceof Error ? error.message : String(error)}`, "error");
    }
  };

  const modelCount = modelsQuery.data?.models?.length || 0;
  const servicesOnline = comfyUI.connected && health.data?.status === "ok";

  const stats = [
    {
      label: "可用模型",
      value: String(modelCount),
      suffix: "个",
      icon: HardDrive,
      detail: "Checkpoint · LoRA · VAE",
      tone: "text-sky-400",
    },
    {
      label: "渲染队列",
      value: String(comfyUI.totalQueue),
      suffix: "个任务",
      icon: Layers3,
      detail: `${comfyUI.queueRunning} 运行 / ${comfyUI.queuePending} 等待`,
      tone: comfyUI.totalQueue > 0 ? "text-amber-400" : "text-violet-400",
    },
    {
      label: "创作项目",
      value: String(jobs.length),
      suffix: "个",
      icon: Film,
      detail: `${completedCount} 已完成 · ${runningCount} 进行中`,
      tone: "text-emerald-400",
    },
  ];

  return (
    <div className="space-y-6 sm:space-y-8">
      <PageHeader
        eyebrow="Creative workspace"
        title="创作工作台"
        description="从文本到成片，掌控每一个创作环节。"
        actions={
          <>
            <input ref={fileInputRef} type="file" accept=".json" className="hidden" onChange={handleImport} />
            <button type="button" onClick={() => fileInputRef.current?.click()} className="btn-secondary">
              <Upload className="h-4 w-4" /> 导入项目
            </button>
            <button type="button" onClick={handleArchive} className="btn-ghost" title="归档 30 天未更新的项目">
              <Archive className="h-4 w-4" /> <span className="hidden sm:inline">归档旧项目</span>
            </button>
          </>
        }
      />

      <section className="studio-hero card grid lg:grid-cols-[minmax(0,1.3fr)_minmax(320px,0.7fr)]">
        <div className="relative z-10 flex flex-col justify-center p-6 sm:p-8 lg:p-10">
          <div className="hero-kicker mb-5">
            <Sparkles className="h-3.5 w-3.5" /> AI STORYTELLING STUDIO
          </div>
          <h2 className="max-w-xl text-3xl font-semibold leading-tight tracking-tight text-gray-950 dark:text-white sm:text-4xl">
            让每一个故事，<br className="hidden sm:block" />都有属于自己的画面。
          </h2>
          <p className="mt-4 max-w-xl text-sm leading-7 text-gray-500 dark:text-ink-400">
            输入小说文本，自动完成分镜分析、角色设定、画面生成、配音与后期合成。
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button type="button" onClick={() => navigate("/create")} className="btn-primary min-h-11 px-5">
              <Plus className="h-4 w-4" /> 新建创作
            </button>
            <button type="button" onClick={() => navigate("/tasks")} className="btn-secondary min-h-11 px-5">
              <Clock3 className="h-4 w-4" /> 查看任务
            </button>
          </div>
          <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-gray-400 dark:text-ink-500">
            {["智能分镜", "角色一致性", "多角色配音", "自动合成"].map((item) => (
              <span key={item} className="flex items-center gap-1.5">
                <CheckCircle2 className="h-3 w-3 text-emerald-500/80" /> {item}
              </span>
            ))}
          </div>
        </div>

        <div className="relative z-10 overflow-hidden border-t border-[var(--color-border)] bg-black/[0.03] dark:bg-black/10 lg:border-l lg:border-t-0">
          <img
            src="/images/studio-mascot.png"
            alt=""
            aria-hidden="true"
            className="absolute inset-0 h-full w-full object-cover object-center opacity-20 dark:opacity-20"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-[var(--color-surface)]/40 via-[var(--color-surface)]/78 to-[var(--color-surface)]" />
          <div className="relative p-6">
            <div className="mb-6 flex items-center justify-between">
              <div>
                <p className="text-[10px] font-semibold tracking-[0.18em] text-gray-400 dark:text-ink-500">RUNTIME</p>
                <h3 className="mt-1 text-sm font-semibold text-gray-800 dark:text-ink-100">本地运行环境</h3>
              </div>
              <span className={cn("status-dot", !servicesOnline && "bg-red-500 shadow-none")} aria-label={servicesOnline ? "服务已连接" : "服务异常"} />
            </div>
            <div className="space-y-3">
              <RuntimeRow icon={Server} label="ComfyUI 引擎" value={comfyUI.connected ? "在线" : comfyUI.isLoading ? "连接中" : "离线"} online={comfyUI.connected} />
              <RuntimeRow icon={Cpu} label="创作后端" value={health.data?.status === "ok" ? "正常" : health.isLoading ? "连接中" : "异常"} online={health.data?.status === "ok"} />
              <RuntimeRow icon={Layers3} label="渲染队列" value={`${comfyUI.queueRunning} 运行 / ${comfyUI.queuePending} 等待`} online />
            </div>
            <div className="mt-6 truncate rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)]/80 px-3 py-2 font-mono text-[10px] text-gray-400 backdrop-blur-sm dark:text-ink-500" title={comfyUI.url}>
              {comfyUI.url || (comfyUI.connected ? "本地 ComfyUI 服务已连接" : "正在检测 ComfyUI 地址")}
            </div>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-4" aria-label="创作数据概览">
        {stats.map((stat) => (
          <div key={stat.label} className="metric-card">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-gray-500 dark:text-ink-400">{stat.label}</span>
              <stat.icon className={cn("h-4 w-4", stat.tone)} />
            </div>
            <div className="mt-4 flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold tabular-nums tracking-tight text-gray-950 dark:text-white">{stat.value}</span>
              <span className="text-xs text-gray-400 dark:text-ink-500">{stat.suffix}</span>
            </div>
            <p className="mt-2 text-[11px] text-gray-400 dark:text-ink-500">{stat.detail}</p>
          </div>
        ))}
      </section>

      <section>
        <div className="mb-4 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-lg font-semibold tracking-tight text-gray-900 dark:text-ink-50">近期项目</h2>
            <p className="mt-1 text-xs text-gray-400 dark:text-ink-500">继续你最近的创作</p>
          </div>
          {jobs.length > 6 && (
            <button type="button" onClick={() => navigate("/tasks")} className="flex items-center gap-1 text-xs font-medium text-gold-600 hover:underline dark:text-gold-400">
              查看全部 <ArrowRight className="h-3 w-3" />
            </button>
          )}
        </div>

        {jobsQuery.isLoading ? (
          <LoadingState label="正在读取近期项目" />
        ) : jobsQuery.isError ? (
          <ErrorState onRetry={() => jobsQuery.refetch()} />
        ) : recentJobs.length === 0 ? (
          <EmptyState
            icon={Film}
            title="你的第一部作品，从这里开始"
            description="粘贴小说文本或导入已有项目，工作台将自动搭建完整的视频创作流程。"
            action={
              <button type="button" onClick={() => navigate("/create")} className="btn-primary">
                <Plus className="h-4 w-4" /> 创建第一个项目
              </button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
            {recentJobs.map((job) => (
              <article key={job.id} className="project-card">
                <button
                  type="button"
                  onClick={() => {
                    setCurrentJob(job.id);
                    navigate(`/storyboard/${job.id}`);
                  }}
                  className="block w-full p-4 text-left"
                  aria-label={`打开项目 ${job.title || job.id}`}
                >
                  <div className="flex items-start gap-3 pr-8">
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-ink-50">{job.title || job.id}</h3>
                      <div className="mt-2 flex items-center gap-2 text-[11px] text-gray-400 dark:text-ink-500">
                        <span>{job.scene_count || 0} 个分镜</span>
                        {job.style && <><span>·</span><span className="truncate">{job.style}</span></>}
                      </div>
                    </div>
                    <StatusBadge status={job.status} />
                  </div>
                  {job.cover_path ? (
                    <div className="mt-4 aspect-video overflow-hidden rounded-lg bg-gray-100 dark:bg-ink-800">
                      <img src={mediaUrl(job.cover_path)} alt={job.title} className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]" />
                    </div>
                  ) : (
                    <div className="mt-4 flex aspect-video items-center justify-center rounded-lg border border-dashed border-[var(--color-border)] bg-[var(--color-surface-elevated)]">
                      <Film className="h-8 w-8 text-gray-300 dark:text-ink-700" />
                    </div>
                  )}
                  <div className="mt-3 flex items-center justify-between text-[11px] text-gray-400 dark:text-ink-500">
                    <span>{job.completed_scenes || 0}/{job.scene_count || 0} 分镜完成</span>
                    <span className="flex items-center gap-1 text-gold-600 dark:text-gold-400">继续创作 <ArrowRight className="h-3 w-3" /></span>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => handleExport(job.id, job.title)}
                  className="absolute right-3 top-3 z-10 rounded-lg border border-[var(--color-border)] bg-[var(--color-surface)] p-2 text-gray-400 opacity-0 shadow-sm transition-all hover:text-gold-500 group-hover:opacity-100 focus:opacity-100"
                  title="导出项目"
                  aria-label={`导出项目 ${job.title || job.id}`}
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </article>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function RuntimeRow({
  icon: Icon,
  label,
  value,
  online,
}: {
  icon: typeof Server;
  label: string;
  value: string;
  online?: boolean;
}) {
  return (
    <div className="runtime-row">
      <Icon className="h-4 w-4 shrink-0 text-gray-400 dark:text-ink-500" />
      <span className="text-xs text-gray-500 dark:text-ink-400">{label}</span>
      <span className={cn("ml-auto truncate text-xs font-medium", online === false ? "text-red-400" : "text-emerald-400")}>{value}</span>
    </div>
  );
}
