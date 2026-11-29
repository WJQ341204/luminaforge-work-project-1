import { useEffect, useRef, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { wsClient } from "@/lib/ws";
import { useJobStore } from "@/stores/jobStore";
import { useProjectStore } from "@/stores/projectStore";
import type { WSMessage, Scene, JobStatusSummary, SceneLiveSnapshot } from "@/lib/types";

/**
 * WebSocket hook — connects to /ws/progress/{job_id} and routes messages to stores + React Query cache
 */
export function useWebSocket(jobId: string | null) {
  const qc = useQueryClient();
  const addWsMessage = useJobStore((s) => s.addWsMessage);
  const setWsConnected = useJobStore((s) => s.setWsConnected);
  const setError = useJobStore((s) => s.setError);
  const updateScene = useProjectStore((s) => s.updateScene);
  const isConnectedRef = useRef(false);

  const patchScene = useCallback(
    (sceneId: number, updates: Partial<Scene>) => {
      if (!jobId) return;
      updateScene(sceneId, updates);
      qc.setQueryData<{ scenes: Scene[] }>(["scenes", jobId], (old) =>
        old
          ? { scenes: old.scenes.map((s) => (s.id === sceneId ? { ...s, ...updates } : s)) }
          : old
      );
      qc.setQueryData<JobStatusSummary>(["job-status", jobId], (old) => {
        if (!old) return old;
        const scenes = old.scenes.map((s) => (s.id === sceneId ? { ...s, ...updates } : s));
        return {
          ...old,
          scenes,
          done_count: scenes.filter((s) => s.status === "done" || s.status === "completed").length,
          error_count: scenes.filter((s) => s.status === "error").length,
        };
      });
    },
    [jobId, qc, updateScene]
  );

  const handleMessage = useCallback(
    (msg: WSMessage) => {
      addWsMessage(msg);

      if (msg.type === "scene_status" && typeof msg.scene_id === "number") {
        const updates: Partial<Scene> = {};
        if (typeof msg.status === "string") updates.status = msg.status as Scene["status"];
        if (typeof msg.error === "string" || typeof msg.error_msg === "string") {
          updates.error_msg = (msg.error || msg.error_msg || "") as string;
        } else if (typeof msg.status === "string" && msg.status !== "error") {
          updates.error_msg = "";
        }
        const progress =
          typeof msg.comfyui_progress === "number"
            ? msg.comfyui_progress
            : typeof msg.progress === "number"
              ? msg.progress
              : undefined;
        if (progress !== undefined) updates.comfyui_progress = progress;
        if (typeof msg.video_mode_used === "string") updates.video_mode_used = msg.video_mode_used;
        if (typeof msg.xingchuang_status === "string") updates.xingchuang_status = msg.xingchuang_status;
        if (typeof msg.xingchuang_task_id === "string") updates.xingchuang_task_id = msg.xingchuang_task_id;
        if (typeof msg.xingchuang_credits === "number") updates.xingchuang_credits = msg.xingchuang_credits;
        if (typeof msg.image_path === "string") updates.image_path = msg.image_path;
        if (typeof msg.video_path === "string") updates.video_path = msg.video_path;
        if (typeof msg.audio_path === "string") updates.audio_path = msg.audio_path;
        if (typeof msg.final_video_path === "string") updates.final_video_path = msg.final_video_path;
        patchScene(msg.scene_id, updates);
      }

      if (msg.type === "comfyui_progress" && typeof msg.scene_id === "number") {
        const progress =
          typeof msg.comfyui_progress === "number"
            ? msg.comfyui_progress
            : typeof msg.progress === "number"
              ? msg.progress
              : undefined;
        if (progress !== undefined) patchScene(msg.scene_id, { comfyui_progress: progress });
      }

      if (msg.type === "job_snapshot" && Array.isArray(msg.scenes)) {
        for (const snap of msg.scenes as SceneLiveSnapshot[]) {
          if (typeof snap.id !== "number") continue;
          const updates: Partial<Scene> = { status: snap.status as Scene["status"] };
          if (typeof snap.error_msg === "string") updates.error_msg = snap.error_msg;
          if (typeof snap.comfyui_progress === "number") updates.comfyui_progress = snap.comfyui_progress;
          if (typeof snap.video_mode_used === "string") updates.video_mode_used = snap.video_mode_used;
          if (typeof snap.xingchuang_status === "string") updates.xingchuang_status = snap.xingchuang_status;
          if (typeof snap.xingchuang_credits === "number") updates.xingchuang_credits = snap.xingchuang_credits;
          patchScene(snap.id, updates);
        }
      }

      if (msg.type === "job_complete" || msg.type === "job_cancelled") {
        if (jobId) {
          qc.invalidateQueries({ queryKey: ["jobs"] });
          qc.invalidateQueries({ queryKey: ["job-status", jobId] });
          qc.invalidateQueries({ queryKey: ["scenes", jobId] });
        }
      }

      if (msg.type === "error") {
        setError((msg.error || msg.message || "未知错误") as string);
      }
    },
    [addWsMessage, patchScene, qc, jobId, setError]
  );

  const handleStatus = useCallback(
    (connected: boolean) => {
      setWsConnected(connected);
      isConnectedRef.current = connected;
    },
    [setWsConnected]
  );

  useEffect(() => {
    if (!jobId) return;

    wsClient.connect(jobId);
    const unsubMsg = wsClient.onMessage(handleMessage);
    const unsubStatus = wsClient.onStatusChange(handleStatus);

    return () => {
      unsubMsg();
      unsubStatus();
      wsClient.disconnect();
      setWsConnected(false);
      setError(null);
    };
  }, [jobId, handleMessage, handleStatus, setWsConnected, setError]);

  return {
    connected: useJobStore((s) => s.wsConnected),
    disconnect: () => wsClient.disconnect(),
  };
}