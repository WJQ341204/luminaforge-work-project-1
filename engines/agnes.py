"""Agnes Video 2.5 Flash 云端视频引擎（OpenAI Videos 兼容 API）。

当前实现文生视频（mode=text）。Agnes 不提供文件上传接口，
keyframe/reference 模式需要调用方提供公开可访问的媒体 URL：
若 GenerateRequest.first_frame 是 http(s) 字符串，则自动走 keyframe 模式。
"""
from __future__ import annotations

import asyncio
import os
from pathlib import Path
from typing import Optional

import httpx

from .base import BaseEngine, ClipResult, EngineError, GenerateRequest, ProviderUnavailable

try:
    import urllib3
    urllib3.disable_warnings()
except Exception:
    pass
HTTP_VERIFY = False

ASPECT_RATIOS = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16"]
POLL_URL = "https://api.agnes-ai.cn/agnesapi"


class AgnesVideoEngine(BaseEngine):
    name = "agnes_video_flash"
    kind = "cloud"
    capability = "both"

    def __init__(self, api_key: str = "", base_url: str = "", model: str = "", size: str = ""):
        self.api_key = (api_key or os.environ.get("AGNES_API_KEY") or "").strip()
        self.base_url = (base_url or os.environ.get("AGNES_BASE_URL") or
                         "https://api.agnes-ai.cn/v1").rstrip("/")
        self.model = model or os.environ.get("AGNES_VIDEO_MODEL") or "agnes-video-2.5-flash"
        self.size = size or os.environ.get("AGNES_VIDEO_SIZE") or "720P"

    def describe(self) -> str:
        return f"Agnes Video 2.5 Flash（{self.model}，{self.size}）"

    def is_available(self) -> bool:
        return bool(self.api_key)

    @staticmethod
    def _aspect_ratio(width: int, height: int) -> str:
        if not width or not height:
            return "16:9"
        ratio = width / height
        return min(ASPECT_RATIOS, key=lambda a: abs(float(a.split(":")[0]) / float(a.split(":")[1]) - ratio))

    @staticmethod
    def _seconds(value: float) -> str:
        return str(max(4, min(12, int(round(float(value or 5))))))

    def _headers(self) -> dict:
        return {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}

    async def _create(self, payload: dict) -> str:
        resp = None
        # 免费队列高峰期可能连续 503 video_queue_full；管线里不宜等太久，超时即回退本地
        try:
            window = float(os.environ.get("AGNES_CREATE_TIMEOUT_SEC") or 300)
        except ValueError:
            window = 300.0
        deadline = asyncio.get_event_loop().time() + window
        delay = 5
        attempt = 0
        async with httpx.AsyncClient(timeout=60, verify=HTTP_VERIFY) as client:
            while True:
                resp = await client.post(f"{self.base_url}/videos", headers=self._headers(), json=payload)
                if resp.status_code in (401, 402, 403):
                    raise ProviderUnavailable(f"Agnes 鉴权/额度失败 HTTP {resp.status_code}: {resp.text[:200]}")
                if resp.status_code == 200:
                    break
                if resp.status_code not in (429, 500, 502, 503, 504):
                    break
                attempt += 1
                remain = deadline - asyncio.get_event_loop().time()
                if remain <= 0:
                    break
                wait = min(delay, remain)
                print(f"[Agnes] 创建请求 HTTP {resp.status_code}，{int(wait)}s 后重试 "
                      f"(第 {attempt} 次，剩余 {int(remain)}s)", flush=True)
                await asyncio.sleep(wait)
                delay = min(delay * 1.6, 60)
        assert resp is not None
        if resp.status_code != 200:
            raise EngineError(f"Agnes 创建任务失败 HTTP {resp.status_code}: {resp.text[:300]}")
        data = resp.json()
        video_id = data.get("video_id") or data.get("id") or data.get("task_id")
        if not video_id:
            raise EngineError(f"Agnes 创建任务未返回 video_id: {str(data)[:300]}")
        return str(video_id)

    async def _wait(self, video_id: str, timeout: float) -> dict:
        deadline = asyncio.get_event_loop().time() + max(60, timeout)
        delay = 1.5
        async with httpx.AsyncClient(timeout=30, verify=HTTP_VERIFY) as client:
            while asyncio.get_event_loop().time() < deadline:
                try:
                    resp = await client.get(
                        POLL_URL,
                        params={"video_id": video_id, "model_name": self.model},
                        headers={"Authorization": f"Bearer {self.api_key}"},
                    )
                    if resp.status_code == 429:
                        await asyncio.sleep(min(delay * 2, 16))
                        delay = min(delay * 2, 16)
                        continue
                    if resp.status_code != 200:
                        raise EngineError(f"Agnes 查询失败 HTTP {resp.status_code}: {resp.text[:200]}")
                    data = resp.json()
                    status = str(data.get("status") or "").lower()
                    if status == "completed":
                        if not data.get("url"):
                            raise EngineError("Agnes 任务 completed 但没有 url")
                        return data
                    if status == "failed":
                        err = data.get("error") or {}
                        raise EngineError(f"Agnes 任务失败: {err.get('message') or str(err)[:200]}")
                    await asyncio.sleep(delay)
                except (httpx.TimeoutException, httpx.NetworkError):
                    await asyncio.sleep(min(delay * 2, 16))
        raise EngineError(f"Agnes 任务轮询超时（{int(timeout)}秒）: video_id={video_id}")

    async def generate(self, req: GenerateRequest) -> ClipResult:
        if not self.is_available():
            raise ProviderUnavailable("未配置 AGNES_API_KEY")

        payload = {
            "model": self.model,
            "prompt": req.prompt,
            "seconds": self._seconds(req.duration_seconds),
            "mode": "text",
            "size": self.size,
            "aspect_ratio": self._aspect_ratio(req.width, req.height),
            "n": 1,
        }
        if req.seed is not None:
            payload["seed"] = int(req.seed) % (2**31)

        first = req.first_frame_url or req.first_frame
        if isinstance(first, str) and first.startswith(("http://", "https://")):
            payload["mode"] = "keyframe"
            payload["first_frame"] = first
            payload.pop("aspect_ratio", None)
            print(f"[Agnes] 图生视频模式，首帧 URL: {first[:60]}…", flush=True)
        elif first is not None:
            print("[Agnes] 本地首帧不可公开访问，自动改用文生视频模式", flush=True)

        video_id = await self._create(payload)
        print(f"[Agnes] 任务已提交: {video_id[:16]}… ({payload['seconds']}s, {payload['size']}, "
              f"{payload.get('aspect_ratio', 'keyframe')})", flush=True)
        result = await self._wait(video_id, req.timeout_seconds or 900)

        out_dir = req.output_dir or (Path(__file__).resolve().parent.parent / "output" / "agnes")
        out_dir.mkdir(parents=True, exist_ok=True)
        dest = out_dir / f"{req.output_name or 'agnes_clip'}.mp4"
        async with httpx.AsyncClient(timeout=180, follow_redirects=True, verify=HTTP_VERIFY) as client:
            async with client.stream("GET", result["url"]) as resp:
                if resp.status_code != 200:
                    raise EngineError(f"Agnes 视频下载失败 HTTP {resp.status_code}")
                with open(dest, "wb") as f:
                    async for chunk in resp.aiter_bytes(1024 * 1024):
                        f.write(chunk)
        if dest.stat().st_size < 10_000:
            raise EngineError(f"Agnes 视频文件过小: {dest.stat().st_size} bytes")
        print(f"[Agnes] 视频已下载: {dest.name} ({dest.stat().st_size / 1e6:.1f}MB)", flush=True)
        return ClipResult(
            video_path=dest,
            engine=self.name,
            model=self.model,
            duration_seconds=float(result.get("seconds") or payload["seconds"]),
            task_id=video_id,
            seed=req.seed,
        )
