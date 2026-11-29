import { useRef } from "react";
import { useNavigate } from "react-router-dom";
import { ListTodo, Trash2, Download, XCircle, RefreshCw, Film, Plus, Loader2, Eye, Upload, Play } from "lucide-react";
import { toast } from "@/stores/toastStore";
import { useJobs, useDeleteJob, useCancelGeneration, useRemerge, useImportVideo, useRunPipeline, useXingchuangProvider } from "@/hooks/useApi";
import { useProjectStore } from "@/stores/projectStore";
import type { JobSummary } from "@/lib/types";
import { mediaUrl } from "@/lib/utils";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/PageStates";
import { StatusBadge } from "@/components/StatusBadge";
import { ProviderAlert } from "@/components/SceneLive";

export function TaskManager() {
  const navigate = useNavigate();
  const jobsQuery = useJobs();
  const deleteMutation = useDeleteJob();
  const cancelMutation = useCancelGeneration();
  const remergeMutation = useRemerge();
  const importMutation = useImportVideo();
  const runMutation = useRunPipeline();
  const providerQuery = useXingchuangProvider();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const setCurrentJob = useProjectStore((s) => s.setCurrentJob);

  const jobs = jobsQuery.data?.jobs || [];

  const handleImportVideo = (file?: File) => {
    if (!file) return;
    importMutation.mutate(
      { file, title: file.name.replace(/\.[^.]+$/, "") },
      {
        onSuccess: () => toast.success("视频已导入任务管理"),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const handleDelete = (jobId: string) => {
    if (!confirm("确定删除此任务？此操作不可撤销。")) return;
    deleteMutation.mutate(jobId, {
      onSuccess: () => toast.success("任务已删除"),
      onError: () => toast.error("删除失败"),
    });
  };

  const handleCancel = (jobId: string) => {
    cancelMutation.mutate(jobId, {
      onSuccess: () => toast.success("任务已取消"),
      onError: () => toast.error("取消失败"),
    });
  };

  const handleRemerge = (jobId: string) => {
    remergeMutation.mutate(jobId, {
      onSuccess: () => toast.success("重新合并已启动"),
      onError: () => toast.error("合并失败"),
    });
  };

  const handleContinue = (jobId: string) => {
    if (!confirm("继续生成会重试未完成或失败的分镜。云端模式可能消耗积分，确定继续？")) return;
    runMutation.mutate(jobId, {
      onSuccess: () => toast.success("生成管线已启动"),
      onError: (error) => toast.error(error.message || "启动生成失败"),
    });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Production queue"
        title="任务管理"
        description={`${jobs.length} 个创作任务，实时掌握生成与合成进度。`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov"
              className="hidden"
              onChange={(event) => {
                handleImportVideo(event.target.files?.[0]);
                event.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="btn-primary"
              disabled={importMutation.isPending}
            >
              {importMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Upload className="h-4 w-4" />}
              导入视频
            </button>
            <button type="button" onClick={() => jobsQuery.refetch()} className="btn-secondary" disabled={jobsQuery.isFetching}>
              <RefreshCw className={`h-4 w-4 ${jobsQuery.isFetching ? "animate-spin" : ""}`} /> 刷新
            </button>
          </div>
        }
      />

      <ProviderAlert message={providerQuery.data?.configured ? providerQuery.data?.message : null} />

      {jobsQuery.isLoading ? (
        <LoadingState label="正在读取任务队列" />
      ) : jobsQuery.isError ? (
        <ErrorState onRetry={() => jobsQuery.refetch()} />
      ) : jobs.length === 0 ? (
        <EmptyState
          icon={ListTodo}
          title="还没有创作任务"
          description="创建项目后，分镜、图像、视频与配音任务都会在这里集中展示。"
          action={
            <button type="button" onClick={() => navigate("/create")} className="btn-primary">
              <Plus className="h-4 w-4" /> 新建创作
            </button>
          }
        />
      ) : (
        <div className="space-y-3">
          {jobs.map((job) => (
            <TaskCard
              key={job.id}
              job={job}
              onView={() => {
                setCurrentJob(job.id);
                navigate(`/storyboard/${job.id}`);
              }}
              onCancel={() => handleCancel(job.id)}
              onDelete={() => handleDelete(job.id)}
              onRemerge={() => handleRemerge(job.id)}
              onContinue={() => handleContinue(job.id)}
              onDownload={() => window.open(`/api/merged-video/${job.id}`, "_blank", "noopener,noreferrer")}
              isCancelling={cancelMutation.isPending && cancelMutation.variables === job.id}
              isRemerging={remergeMutation.isPending && remergeMutation.variables === job.id}
              isContinuing={runMutation.isPending && runMutation.variables === job.id}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function TaskCard({
  job,
  onView,
  onCancel,
  onDelete,
  onRemerge,
  onContinue,
  onDownload,
  isCancelling,
  isRemerging,
  isContinuing,
}: {
  job: JobSummary;
  onView: () => void;
  onCancel: () => void;
  onDelete: () => void;
  onRemerge: () => void;
  onContinue: () => void;
  onDownload: () => void;
  isCancelling: boolean;
  isRemerging: boolean;
  isContinuing: boolean;
}) {
  const isRunning = ["running", "generating", "generating_img", "generating_vid", "generating_video", "generating_tts", "storyboard", "qa_testing"].includes(job.status);
  const isComplete = job.status === "complete" || job.status === "completed" || job.status === "done";
  const isError = job.status === "error" || job.status === "failed" || job.status === "interrupted";
  const completedScenes = job.completed_scenes || 0;
  const totalScenes = job.scene_count || 0;
  const progress = totalScenes > 0 ? Math.round((completedScenes / totalScenes) * 100) : 0;

  return (
    <article className="card flex flex-col gap-4 p-4 sm:flex-row sm:items-start">
      <div className="h-28 w-full shrink-0 overflow-hidden rounded-lg bg-[var(--color-surface-elevated)] sm:h-20 sm:w-20">
        {job.cover_path ? (
          <img src={mediaUrl(job.cover_path)} alt={job.title} className="h-full w-full object-cover" />
        ) : (
          <div className="flex h-full items-center justify-center">
            <Film className="h-7 w-7 text-gray-300 dark:text-ink-700" />
          </div>
        )}
      </div>

      <div className="min-w-0 flex-1 space-y-2.5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="truncate text-sm font-semibold text-gray-900 dark:text-ink-50">{job.title || job.id}</h3>
          <StatusBadge status={job.status} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-400 dark:text-ink-500">
          <span className="font-mono">{job.id.slice(0, 8)}</span>
          {totalScenes > 0 && <span>{completedScenes}/{totalScenes} 分镜</span>}
          {job.style && <span>{job.style}</span>}
        </div>
        {totalScenes > 0 && (isRunning || isError || isComplete) && (
          <div className="w-full overflow-hidden rounded-full bg-gray-200 dark:bg-white/5" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="分镜完成进度">
            <div className="h-1.5 rounded-full bg-gradient-to-r from-amber-500 to-gold-300 transition-all" style={{ width: `${progress}%` }} />
          </div>
        )}
        {isError && <p className="text-xs text-red-500">任务执行出错或中断，打开项目可查看每镜错误并继续生成。</p>}
      </div>

      <div className="flex flex-wrap items-center justify-end gap-1 border-t border-[var(--color-border)] pt-3 sm:shrink-0 sm:flex-col sm:border-0 sm:pt-0">
        <button type="button" onClick={onView} className="btn-ghost text-xs" title="查看分镜" aria-label="查看分镜">
          <Eye className="h-4 w-4" />
        </button>
        {(isError || (!isRunning && !isComplete && totalScenes > 0)) && (
          <button type="button" onClick={onContinue} disabled={isContinuing} className="btn-ghost text-xs text-emerald-500" title="继续生成" aria-label="继续生成">
            {isContinuing ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
          </button>
        )}
        {isRunning && (
          <button type="button" onClick={onCancel} disabled={isCancelling} className="btn-ghost text-xs text-red-500" title="取消任务" aria-label="取消任务">
            {isCancelling ? <Loader2 className="h-4 w-4 animate-spin" /> : <XCircle className="h-4 w-4" />}
          </button>
        )}
        {isComplete && (
          <>
            <button type="button" onClick={onDownload} className="btn-ghost text-xs text-emerald-500" title="下载视频" aria-label="下载视频">
              <Download className="h-4 w-4" />
            </button>
            <button type="button" onClick={onRemerge} disabled={isRemerging} className="btn-ghost text-xs" title="重新合并" aria-label="重新合并">
              {isRemerging ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            </button>
          </>
        )}
        <button type="button" onClick={onDelete} className="btn-ghost text-xs text-red-500" title="删除任务" aria-label="删除任务">
          <Trash2 className="h-4 w-4" />
        </button>
      </div>
    </article>
  );
}
