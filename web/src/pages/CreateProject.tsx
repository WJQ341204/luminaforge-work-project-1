import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Upload,
  FileText,
  Settings2,
  Sparkles,
  ChevronRight,
  ChevronLeft,
  Check,
  Loader2,
  Cloud,
  AlertCircle,
} from "lucide-react";
import { toast } from "@/stores/toastStore";
import { useGenerate, useXingchuangProvider } from "@/hooks/useApi";
import { useModelList } from "@/hooks/useModelList";
import { useSettingsStore } from "@/stores/settingsStore";
import { useProjectStore } from "@/stores/projectStore";
import { cn } from "@/lib/utils";
import type { GenerateRequest } from "@/lib/types";
import { PageHeader } from "@/components/PageStates";

const STEPS = ["上传文本", "模型选择", "高级配置", "确认生成"];

const VIDEO_MODE_LABELS: Record<string, string> = {
  local: "本地 (LTX/ComfyUI)",
  cloud_t2v: "云端文生视频",
  ltx_t2v: "LTX 文生视频",
  wan_i2v: "Wan 2.2 I2V",
  xingchuang_i2v: "星创工坊 · 图生视频",
  xingchuang_t2v: "星创工坊 · 文生视频",
};

const STYLE_PRESETS = [
  { value: "cinematic", label: "电影感", desc: "好莱坞级调色，质感厚重" },
  { value: "anime", label: "动漫风", desc: "日式动画色彩，明亮鲜艳" },
  { value: "realistic", label: "写实风", desc: "照片级真实感" },
  { value: "watercolor", label: "水彩风", desc: "柔和水彩画风格" },
  { value: "ink", label: "水墨风", desc: "中国传统水墨画" },
];

export function CreateProject() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [novelText, setNovelText] = useState("");
  const [novelTitle, setNovelTitle] = useState("");
  const [isDragging, setIsDragging] = useState(false);
  const generateMutation = useGenerate();
  const models = useModelList();
  const settings = useSettingsStore();
  const setCurrentJob = useProjectStore((s) => s.setCurrentJob);
  const xingchuang = useXingchuangProvider();
  const isXingchuang = settings.videoMode.startsWith("xingchuang_");
  const cloudModels = (xingchuang.data?.models || []).filter((model) => model.kind.includes("video"));
  const selectedCloudModel = cloudModels.find((model) => model.id === settings.xingchuangModel);
  const selectedCloudChannel = selectedCloudModel?.channels.find(
    (channel) => channel.id === settings.xingchuangChannel
  );
  const effectiveBudget = settings.xingchuangMaxCredits > 0
    ? settings.xingchuangMaxCredits
    : xingchuang.data?.defaults.max_credits || 0;

  useEffect(() => {
    if (!isXingchuang || !xingchuang.data || cloudModels.length === 0) return;
    if (!cloudModels.some((model) => model.id === settings.xingchuangModel)) {
      settings.update({ xingchuangModel: cloudModels[0].id, xingchuangChannel: cloudModels[0].channels[0]?.id || "" });
    }
  }, [isXingchuang, xingchuang.data, cloudModels, settings.xingchuangModel, settings.update]);

  useEffect(() => {
    if (!selectedCloudModel) return;
    if (!selectedCloudModel.channels.some((channel) => channel.id === settings.xingchuangChannel)) {
      settings.update({ xingchuangChannel: selectedCloudModel.channels[0]?.id || "" });
    }
  }, [selectedCloudModel, settings.xingchuangChannel, settings.update]);

  const handleFileUpload = async (file: File) => {
    if (!/\.(txt|md)$/i.test(file.name)) {
      toast.error("请上传 .txt 或 .md 文本文件");
      return;
    }
    try {
      const text = await file.text();
      setNovelText(text);
      setNovelTitle(file.name.replace(/\.[^.]+$/, ""));
      toast.success(`已加载: ${file.name}`);
    } catch {
      toast.error("文件读取失败");
    }
  };

  const handleGenerate = async () => {
    if (!novelText.trim()) {
      toast.error("请输入或上传小说文本");
      return;
    }

    const req: GenerateRequest = {
      novel_text: novelText,
      novel_title: novelTitle,
      deepseek_key: settings.deepseekKey,
      img_checkpoint: settings.imgCheckpoint,
      vid_checkpoint: settings.vidCheckpoint,
      use_hires_fix: settings.useHiresFix,
      use_ipadapter: settings.useIpadapter,
      use_pulid: settings.usePulid,
      kling_api_key: settings.klingApiKey,
      use_wan21: settings.useWan21,
      use_env_anchor: settings.useEnvAnchor,
      use_color_grading: settings.useColorGrading,
      use_fade_transition: settings.useFadeTransition,
      style: settings.style,
      use_ken_burns: settings.useKenBurns,
      use_dual_frame: settings.useDualFrame,
      use_manga_fx: settings.useMangaFx,
      use_multi_shot: settings.useMultiShot,
      video_mode: settings.videoMode,
      xingchuang_model: settings.xingchuangModel,
      xingchuang_channel: settings.xingchuangChannel,
      xingchuang_max_credits: effectiveBudget,
      tts_enabled: settings.ttsEnabled,
      smart_dubbing: settings.smartDubbing,
    };

    try {
      const result = await generateMutation.mutateAsync(req);
      if (result.job_id) {
        setCurrentJob(result.job_id);
        toast.success("项目已创建，开始生成...");
        navigate(`/storyboard/${result.job_id}`);
      }
    } catch (err) {
      toast.error(`生成失败: ${err instanceof Error ? err.message : "未知错误"}`);
    }
  };

  const canProceed = () => {
    switch (step) {
      case 0:
        return novelText.trim().length > 0;
      case 1:
        return true; // Model selection has defaults
      case 2:
        return !isXingchuang || (
          !!xingchuang.data?.configured &&
          !!selectedCloudModel &&
          !!selectedCloudChannel &&
          effectiveBudget > 0
        );
      case 3:
        return true;
      default:
        return false;
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        eyebrow="New production"
        title="创建项目"
        description="从一段文字开始，四步搭建你的视频创作流程。"
      />

      <ol className="grid grid-cols-4 gap-2" aria-label="创建项目步骤">
        {STEPS.map((label, index) => (
          <li key={label}>
            <div
              aria-current={index === step ? "step" : undefined}
              className={cn(
                "flex min-h-16 flex-col items-center justify-center gap-1.5 rounded-2xl border px-1 py-3 text-center transition-all sm:flex-row sm:gap-2.5 sm:px-3 sm:text-left",
                index === step
                  ? "border-sky-500/30 bg-gradient-to-br from-sky-500/[0.12] to-sky-500/[0.04] text-sky-700 shadow-[0_8px_24px_rgba(0,113,227,0.06)] dark:text-sky-300"
                  : index < step
                  ? "border-emerald-500/20 bg-emerald-500/5 text-emerald-600 dark:text-emerald-400"
                  : "border-[var(--color-border)] bg-[var(--color-surface)] text-gray-400 dark:text-ink-500"
              )}
            >
              <span
                className={cn(
                  "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold",
                  index === step
                    ? "bg-sky-500 text-white"
                    : index < step
                    ? "bg-emerald-500/15 text-emerald-500"
                    : "bg-gray-100 dark:bg-white/5"
                )}
              >
                {index < step ? <Check className="h-3.5 w-3.5" /> : index + 1}
              </span>
              <span className="text-[11px] font-medium sm:text-xs">{label}</span>
            </div>
          </li>
        ))}
      </ol>

      <div className="card min-h-[430px] p-4 sm:p-6 lg:p-7">
        {step === 0 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <FileText className="w-5 h-5 text-gold-500" />
              <h2 className="text-lg font-semibold">输入小说文本</h2>
            </div>

            {/* Upload area */}
            <div
              onDragOver={(event) => {
                event.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(event) => {
                event.preventDefault();
                setIsDragging(false);
                const file = event.dataTransfer.files?.[0];
                if (file) handleFileUpload(file);
              }}
              className={cn(
                "rounded-2xl border border-dashed transition-colors",
                isDragging ? "border-gold-400 bg-gold-500/10" : "border-[var(--color-border)] bg-[var(--color-surface-elevated)] hover:border-gold-500/50"
              )}
            >
              <label htmlFor="novel-file" className="flex cursor-pointer flex-col items-center justify-center px-4 py-8 text-center sm:py-10">
                <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-xl bg-gold-500/10 text-gold-500">
                  <Upload className="h-5 w-5" />
                </div>
                <span className="text-sm font-medium text-gray-700 dark:text-ink-200">
                  {isDragging ? "松开即可载入文本" : "点击或拖拽上传小说文本"}
                </span>
                <span className="mt-1.5 text-xs text-gray-400 dark:text-ink-500">支持 .txt 与 .md 文件</span>
                <input
                  id="novel-file"
                  type="file"
                  accept=".txt,.md"
                  className="hidden"
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) handleFileUpload(file);
                    event.target.value = "";
                  }}
                />
              </label>
            </div>

            {/* Title input */}
            <div>
              <label htmlFor="novel-title" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-ink-300">
                标题（可选）
              </label>
              <input
                id="novel-title"
                type="text"
                value={novelTitle}
                onChange={(e) => setNovelTitle(e.target.value)}
                placeholder="给项目起个名字..."
                className="input"
              />
            </div>

            {/* Text area */}
            <div>
              <label htmlFor="novel-text" className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-ink-300">
                小说文本
              </label>
              <textarea
                id="novel-text"
                value={novelText}
                onChange={(e) => setNovelText(e.target.value)}
                placeholder="粘贴或输入小说文本..."
                rows={10}
                className="input min-h-56 resize-y font-mono text-sm leading-7"
              />
              <div className="mt-1.5 flex justify-between text-xs text-gray-400 dark:text-ink-500">
                <span>建议至少 100 字，以获得更完整的分镜</span>
                <span className="tabular-nums">{novelText.length} 字</span>
              </div>
            </div>
          </div>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <Settings2 className="w-5 h-5 text-gold-500" />
              <h2 className="text-lg font-semibold">选择模型</h2>
            </div>

            {/* Image model */}
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 mb-1 block">
                图像模型 (Checkpoint)
              </label>
              <select
                value={settings.imgCheckpoint}
                onChange={(e) => settings.update({ imgCheckpoint: e.target.value })}
                className="input"
              >
                {models.checkpoints.length > 0 ? (
                  models.checkpoints.map((m) => (
                    <option key={m.name} value={m.name}>
                      {m.name}
                    </option>
                  ))
                ) : (
                  <option value={settings.imgCheckpoint}>
                    {settings.imgCheckpoint} (默认)
                  </option>
                )}
              </select>
            </div>

            {/* Video model */}
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 mb-1 block">
                视频模型
              </label>
              <select
                value={settings.vidCheckpoint}
                onChange={(e) => settings.update({ vidCheckpoint: e.target.value })}
                className="input"
              >
                <option value={settings.vidCheckpoint}>
                  {settings.vidCheckpoint} (默认)
                </option>
              </select>
            </div>

            {/* Style preset */}
            <div>
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 mb-2 block">
                风格预设
              </label>
              <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
                {STYLE_PRESETS.map((preset) => (
                  <button
                    key={preset.value}
                    onClick={() => settings.update({ style: preset.value })}
                    className={cn(
                      "rounded-2xl border p-3 text-left transition-all",
                      settings.style === preset.value
                        ? "border-sky-500/40 bg-sky-500/[0.08] ring-1 ring-sky-500/15"
                        : "border-[var(--color-border)] bg-[var(--color-surface-elevated)] hover:border-gold-500/30"
                    )}
                  >
                    <div className="font-medium text-sm">{preset.label}</div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      {preset.desc}
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Character consistency */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 block">
                角色一致性
              </label>
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.usePulid}
                    onChange={(e) => settings.update({ usePulid: e.target.checked })}
                    className="rounded"
                  />
                  PuLID (最强)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useIpadapter}
                    onChange={(e) => settings.update({ useIpadapter: e.target.checked })}
                    className="rounded"
                  />
                  IP-Adapter (中等)
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useHiresFix}
                    onChange={(e) => settings.update({ useHiresFix: e.target.checked })}
                    className="rounded"
                  />
                  Hires.fix 高清修复
                </label>
              </div>
            </div>

            {/* Scene consistency */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 block">
                场景一致性
              </label>
              <div className="flex flex-wrap gap-x-5 gap-y-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useEnvAnchor}
                    onChange={(e) => settings.update({ useEnvAnchor: e.target.checked })}
                    className="rounded"
                  />
                  环境参考图固定
                </label>
              </div>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-gold-500" />
              <h2 className="text-lg font-semibold">高级配置</h2>
            </div>

            {/* TTS */}
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-sm font-medium">
                <input
                  type="checkbox"
                  checked={settings.ttsEnabled}
                  onChange={(e) => settings.update({ ttsEnabled: e.target.checked })}
                  className="rounded"
                />
                启用 TTS 配音
              </label>
              {settings.ttsEnabled && (
                <div className="ml-6 space-y-2">
                  <label className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={settings.smartDubbing}
                      onChange={(e) => settings.update({ smartDubbing: e.target.checked })}
                      className="rounded"
                    />
                    智能多角色配音
                  </label>
                  <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_150px]">
                    <select
                      value={settings.ttsVoice}
                      onChange={(e) => settings.update({ ttsVoice: e.target.value })}
                      className="input flex-1"
                    >
                      <option value="zh-CN-XiaoxiaoNeural">晓晓 (女声)</option>
                      <option value="zh-CN-YunxiNeural">云希 (男声)</option>
                      <option value="zh-CN-YunyangNeural">云扬 (男声)</option>
                      <option value="zh-CN-XiaoyiNeural">晓伊 (女声)</option>
                      <option value="zh-CN-YunjianNeural">云健 (男声)</option>
                    </select>
                    <select
                      value={settings.ttsRate}
                      onChange={(e) => settings.update({ ttsRate: e.target.value })}
                      className="input w-full sm:w-auto"
                    >
                      <option value="+0%">正常语速</option>
                      <option value="+5%">稍快 +5%</option>
                      <option value="+10%">快 +10%</option>
                      <option value="-5%">稍慢 -5%</option>
                      <option value="-10%">慢 -10%</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {/* Post-processing */}
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700 dark:text-ink-300 block">
                后期处理
              </label>
              <div className="grid grid-cols-2 gap-3">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useColorGrading}
                    onChange={(e) => settings.update({ useColorGrading: e.target.checked })}
                    className="rounded"
                  />
                  调色
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useFadeTransition}
                    onChange={(e) => settings.update({ useFadeTransition: e.target.checked })}
                    className="rounded"
                  />
                  淡入淡出转场
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useMangaFx}
                    onChange={(e) => settings.update({ useMangaFx: e.target.checked })}
                    className="rounded"
                  />
                  漫剧特效
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={settings.useMultiShot}
                    onChange={(e) => settings.update({ useMultiShot: e.target.checked })}
                    className="rounded"
                  />
                  多镜头合成
                </label>
              </div>
            </div>

            {/* Video mode */}
            <div>
              <label htmlFor="video-mode" className="text-sm font-medium text-gray-700 dark:text-ink-300 mb-1 block">
                视频生成模式
              </label>
              <select
                id="video-mode"
                value={settings.videoMode}
                onChange={(e) => settings.update({ videoMode: e.target.value })}
                className="input"
              >
                <option value="local">本地 (LTX/ComfyUI)</option>
                <option value="cloud_t2v">云端文生视频</option>
                <option value="ltx_t2v">LTX 文生视频</option>
                <option value="wan_i2v">Wan 2.2 I2V (稳定管线)</option>
                <option value="xingchuang_i2v">星创工坊 · 图生视频</option>
                <option value="xingchuang_t2v">星创工坊 · 文生视频</option>
              </select>
            </div>

            {isXingchuang && (
              <div className="rounded-xl border border-[var(--color-border)] bg-[var(--color-surface-elevated)] p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Cloud className="h-4 w-4 text-gold-500" />
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-ink-200">星创工坊云端渠道</h3>
                  <span className={cn(
                    "ml-auto rounded-full px-2 py-0.5 text-[11px]",
                    xingchuang.data?.configured
                      ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                      : "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                  )}>
                    {xingchuang.isLoading ? "检测中" : xingchuang.data?.configured ? "已连接配置" : "未配置"}
                  </span>
                </div>

                {xingchuang.isLoading ? (
                  <div className="flex items-center gap-2 text-sm text-gray-500 dark:text-ink-400">
                    <Loader2 className="h-4 w-4 animate-spin" /> 正在读取模型目录
                  </div>
                ) : xingchuang.data?.configured ? (
                  <div className="space-y-3">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div>
                        <label htmlFor="xingchuang-model" className="mb-1 block text-xs font-medium text-gray-500 dark:text-ink-400">
                          公开模型
                        </label>
                        <select
                          id="xingchuang-model"
                          value={settings.xingchuangModel}
                          onChange={(event) => {
                            const model = cloudModels.find((item) => item.id === event.target.value);
                            settings.update({
                              xingchuangModel: event.target.value,
                              xingchuangChannel: model?.channels[0]?.id || "",
                            });
                          }}
                          className="input"
                        >
                          {cloudModels.map((model) => (
                            <option key={model.id} value={model.id}>{model.name}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="xingchuang-channel" className="mb-1 block text-xs font-medium text-gray-500 dark:text-ink-400">
                          渠道
                        </label>
                        <select
                          id="xingchuang-channel"
                          value={settings.xingchuangChannel}
                          onChange={(event) => settings.update({ xingchuangChannel: event.target.value })}
                          className="input"
                        >
                          {(selectedCloudModel?.channels || []).map((channel) => (
                            <option key={channel.id} value={channel.id}>
                              {channel.label}{channel.status ? ` · ${channel.status}` : ""}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <div>
                      <label htmlFor="xingchuang-budget" className="mb-1 block text-xs font-medium text-gray-500 dark:text-ink-400">
                        单段最大积分预算
                      </label>
                      <input
                        id="xingchuang-budget"
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={settings.xingchuangMaxCredits || ""}
                        onChange={(event) => settings.update({ xingchuangMaxCredits: Number(event.target.value) || 0 })}
                        placeholder={xingchuang.data.defaults.max_credits ? `后端默认 ${xingchuang.data.defaults.max_credits}` : "请输入预算"}
                        className="input"
                      />
                      <p className="mt-1 text-xs text-gray-400 dark:text-ink-500">
                        10 积分 = 1 元。系统先报价，超过预算不会提交任务。
                      </p>
                    </div>
                    {xingchuang.data.message && (
                      <p className="flex items-start gap-1.5 text-xs text-amber-600 dark:text-amber-400">
                        <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> {xingchuang.data.message}
                      </p>
                    )}
                  </div>
                ) : (
                  <p className="flex items-start gap-1.5 text-sm text-amber-600 dark:text-amber-400">
                    <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                    {xingchuang.data?.message || "请在后端 .env 配置星创工坊地址、API Key 与积分预算。"}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-5 h-5 text-gold-500" />
              <h2 className="text-lg font-semibold">确认生成</h2>
            </div>

            <div className="space-y-3">
              <SummaryRow label="标题" value={novelTitle || "(未命名)"} />
              <SummaryRow label="文本长度" value={`${novelText.length} 字`} />
              <SummaryRow label="图像模型" value={settings.imgCheckpoint} />
              <SummaryRow label="风格" value={settings.style} />
              <SummaryRow
                label="角色一致性"
                value={[
                  settings.usePulid && "PuLID",
                  settings.useIpadapter && "IP-Adapter",
                  settings.useHiresFix && "Hires.fix",
                ]
                  .filter(Boolean)
                  .join(" + ") || "无"}
              />
              <SummaryRow
                label="场景一致性"
                value={settings.useEnvAnchor ? "环境参考图固定" : "文字级环境控制"}
              />
              <SummaryRow
                label="TTS 配音"
                value={settings.ttsEnabled ? `${settings.ttsVoice} (${settings.ttsRate})` : "关闭"}
              />
              <SummaryRow label="视频模式" value={VIDEO_MODE_LABELS[settings.videoMode] || settings.videoMode} />
              {isXingchuang && (
                <>
                  <SummaryRow label="云端模型" value={selectedCloudModel?.name || "未选择"} />
                  <SummaryRow label="云端渠道" value={selectedCloudChannel?.label || "未选择"} />
                  <SummaryRow label="单段预算" value={`${effectiveBudget || 0} 积分`} />
                </>
              )}
              <SummaryRow
                label="后期处理"
                value={[
                  settings.useColorGrading && "调色",
                  settings.useFadeTransition && "转场",
                  settings.useMangaFx && "漫剧特效",
                ]
                  .filter(Boolean)
                  .join(" + ") || "无"}
              />
            </div>

            <div className="bg-gold-50 dark:bg-gold-900/10 border border-gold-200 dark:border-gold-800 rounded-lg p-4">
              <p className="text-sm text-gold-700 dark:text-gold-400">
                点击「开始生成」后，系统将自动执行：分镜分析 → 提示词生成 →
                图像生成 → 视频生成 → TTS配音 → 字幕烧录 → 视频合并 → QA质检
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Navigation buttons */}
    <div className="flex items-center justify-between gap-3 border-t border-[var(--color-border)] pt-5">
        <button
          onClick={() => setStep((s) => Math.max(0, s - 1))}
          disabled={step === 0}
          className="btn-secondary disabled:opacity-30"
        >
          <ChevronLeft className="w-4 h-4" />
          上一步
        </button>

        {step < STEPS.length - 1 ? (
          <button
            onClick={() => setStep((s) => s + 1)}
            disabled={!canProceed()}
            className="btn-primary disabled:opacity-30"
          >
            下一步
            <ChevronRight className="w-4 h-4" />
          </button>
        ) : (
          <button
            onClick={handleGenerate}
            disabled={generateMutation.isPending}
            className="btn-primary"
          >
            {generateMutation.isPending ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Sparkles className="w-4 h-4" />
            )}
            开始生成
          </button>
        )}
      </div>
    </div>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-2 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <span className="shrink-0 text-gray-500 dark:text-ink-400">{label}</span>
      <span className="min-w-0 break-words text-right font-medium text-gray-900 dark:text-ink-100 sm:text-left">
        {value}
      </span>
    </div>
  );
}
