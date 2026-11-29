"""Agnes Image 2.5 Flash 文生图/图生图引擎。

生成结果返回可公开访问的 URL，可直接作为 Agnes Video 的 first_frame。
输入参考图支持 Data URI Base64，因此本地图片也能走图生图并换回公网 URL。
"""
from __future__ import annotations

import asyncio
import base64
import os
from pathlib import Path
from typing import Optional

import httpx

from .base import BaseEngine, EngineError, ProviderUnavailable

IMAGE_URL = "https://api.agnes-ai.cn/v1/images/generations"

# Agnes 国内 CDN 的部分节点证书链较弱，Windows 上 httpx 默认校验会报
# "EE certificate key too weak"，导致生成成功但下载图片失败。这里对该服务统一关闭
# 证书校验（仅用于 Agnes 自家域名，传输的是公开图片/API 数据）。
try:
    import urllib3
    urllib3.disable_warnings()
except Exception:
    pass
HTTP_VERIFY = False


class AgnesImageEngine(BaseEngine):
    name = "agnes_image_flash"
    kind = "cloud"
    capability = "both"

    def __init__(self, api_key: str = "", model: str = "", size: str = ""):
        self.api_key = (api_key or os.environ.get("AGNES_API_KEY") or "").strip()
        self.model = model or os.environ.get("AGNES_IMAGE_MODEL") or "agnes-image-2.5-flash"
        self.size = size or os.environ.get("AGNES_IMAGE_SIZE") or "1K"

    def is_available(self) -> bool:
        return bool(self.api_key)

    def describe(self) -> str:
        return f"Agnes Image 2.5 Flash（{self.model}，{self.size}）"

    @staticmethod
    def _ratio(width: int, height: int) -> str:
        if not width or not height:
            return "9:16"
        r = width / height
        options = ["21:9", "16:9", "4:3", "1:1", "3:4", "9:16", "2:3", "3:2"]
        return min(options, key=lambda a: abs(float(a.split(":")[0]) / float(a.split(":")[1]) - r))

    async def generate(self, prompt: str, width: int = 736, height: int = 1312,
                       output_path: Optional[Path] = None,
                       input_image: Optional[Path] = None) -> dict:
        """返回 {"url": 公网URL, "path": 本地Path}。"""
        if not self.is_available():
            raise ProviderUnavailable("未配置 AGNES_API_KEY")

        body = {
            "model": self.model,
            "prompt": prompt,
            "size": self.size,
            "extra_body": {
                "response_format": "url",
                "ratio": self._ratio(width, height),
            },
        }
        if input_image is not None:
            data = Path(input_image).read_bytes()
            mime = "image/png" if str(input_image).lower().endswith(".png") else "image/jpeg"
            body["extra_body"]["image"] = [f"data:{mime};base64,{base64.b64encode(data).decode()}"]
            print(f"[AgnesImage] 图生图输入: {Path(input_image).name}", flush=True)

        deadline = asyncio.get_event_loop().time() + 600
        delay = 5
        async with httpx.AsyncClient(timeout=360, verify=HTTP_VERIFY) as client:
            while True:
                resp = await client.post(
                    IMAGE_URL,
                    headers={"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"},
                    json=body,
                )
                if resp.status_code == 200:
                    break
                if resp.status_code in (401, 402, 403):
                    raise ProviderUnavailable(f"Agnes Image 鉴权/额度失败 HTTP {resp.status_code}: {resp.text[:200]}")
                if resp.status_code not in (429, 500, 502, 503, 504):
                    raise EngineError(f"Agnes Image 失败 HTTP {resp.status_code}: {resp.text[:300]}")
                remain = deadline - asyncio.get_event_loop().time()
                if remain <= 0:
                    raise EngineError(f"Agnes Image 排队超时: HTTP {resp.status_code}")
                print(f"[AgnesImage] HTTP {resp.status_code}，{int(min(delay, remain))}s 后重试", flush=True)
                await asyncio.sleep(min(delay, remain))
                delay = min(delay * 1.6, 60)

        data = resp.json()
        try:
            url = data["data"][0]["url"]
        except (KeyError, IndexError, TypeError):
            raise EngineError(f"Agnes Image 未返回 URL: {str(data)[:300]}")
        if not url:
            raise EngineError("Agnes Image 返回空 URL")

        local = None
        if output_path is not None:
            output_path = Path(output_path)
            output_path.parent.mkdir(parents=True, exist_ok=True)
            async with httpx.AsyncClient(timeout=180, follow_redirects=True, verify=HTTP_VERIFY) as client:
                r = await client.get(url)
                if r.status_code == 200:
                    output_path.write_bytes(r.content)
                    local = output_path
                    print(f"[AgnesImage] 图片已下载: {output_path.name} "
                          f"({len(r.content) / 1e6:.1f}MB)", flush=True)
        return {"url": url, "path": local}
