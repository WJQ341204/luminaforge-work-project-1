from __future__ import annotations

import asyncio
import hashlib
import ipaddress
import json
import math
import mimetypes
import os
import re
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Awaitable, Callable, Optional
from urllib.parse import quote, urljoin, urlsplit, urlunsplit

import httpx

from .base import BaseEngine, ClipResult, EngineError, GenerateRequest, ProviderUnavailable


_ASSET_LIMITS = {
    ".jpg": 30 * 1024 * 1024,
    ".jpeg": 30 * 1024 * 1024,
    ".png": 30 * 1024 * 1024,
    ".webp": 30 * 1024 * 1024,
    ".mp4": 200 * 1024 * 1024,
    ".webm": 200 * 1024 * 1024,
    ".mov": 200 * 1024 * 1024,
    ".m4v": 200 * 1024 * 1024,
    ".mp3": 15 * 1024 * 1024,
    ".wav": 15 * 1024 * 1024,
    ".m4a": 15 * 1024 * 1024,
    ".aac": 15 * 1024 * 1024,
    ".ogg": 15 * 1024 * 1024,
}
_VIDEO_SUFFIXES = {".mp4", ".webm", ".mov", ".m4v"}
_NONTERMINAL = {"queued", "running", "in_progress", "submission_pending", "output_pending", "pending"}
_SUCCESS = {"succeeded", "completed"}
_FAILURE = {"failed", "cancelled", "canceled"}
_REQUEST_KEY = re.compile(r"^[A-Za-z0-9_.:-]{8,100}$")


class XingchuangAPIError(EngineError):
    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code


class XingchuangNetworkError(EngineError):
    pass


@dataclass
class XingchuangConfig:
    base_url: str
    api_key: str
    model: str = ""
    channel: str = ""
    max_credits: float = 0.0
    poll_interval: float = 5.0
    task_timeout: float = 1800.0
    request_timeout: float = 45.0

    @classmethod
    def from_env(
        cls,
        model: str = "",
        channel: str = "",
        max_credits: Optional[float] = None,
    ) -> "XingchuangConfig":
        budget = max_credits
        if budget is None or budget <= 0:
            budget = _as_float(os.environ.get("XINGCHUANG_MAX_CREDITS", ""))
        return cls(
            base_url=os.environ.get("XINGCHUANG_BASE_URL", "").strip(),
            api_key=os.environ.get("XINGCHUANG_API_KEY", "").strip(),
            model=(model or os.environ.get("XINGCHUANG_MODEL", "")).strip(),
            channel=(channel or os.environ.get("XINGCHUANG_CHANNEL", "")).strip(),
            max_credits=float(budget or 0),
            poll_interval=max(1.0, _as_float(os.environ.get("XINGCHUANG_POLL_INTERVAL", "5")) or 5),
            task_timeout=max(60.0, _as_float(os.environ.get("XINGCHUANG_TASK_TIMEOUT", "1800")) or 1800),
            request_timeout=max(5.0, _as_float(os.environ.get("XINGCHUANG_REQUEST_TIMEOUT", "45")) or 45),
        )

    def validate_transport(self) -> None:
        if not self.base_url:
            raise ProviderUnavailable("未配置 XINGCHUANG_BASE_URL")
        if not self.api_key:
            raise ProviderUnavailable("未配置 XINGCHUANG_API_KEY")
        if any(ch.isspace() for ch in self.api_key):
            raise ProviderUnavailable("XINGCHUANG_API_KEY 格式无效")
        self.base_url = _validate_base_url(self.base_url)

    def validate_generation(self) -> None:
        self.validate_transport()
        if not math.isfinite(self.max_credits) or self.max_credits <= 0:
            raise ProviderUnavailable("请设置 XINGCHUANG_MAX_CREDITS 或项目单段积分预算")


def _as_float(value: Any) -> float:
    try:
        return float(value)
    except (TypeError, ValueError):
        return 0.0


def _validate_base_url(value: str) -> str:
    parsed = urlsplit(value)
    host = (parsed.hostname or "").lower().rstrip(".")
    if parsed.scheme != "https" or not host:
        raise ProviderUnavailable("XINGCHUANG_BASE_URL 必须是完整的 HTTPS 地址")
    if parsed.username or parsed.password:
        raise ProviderUnavailable("XINGCHUANG_BASE_URL 不能包含用户信息")
    if parsed.query or parsed.fragment:
        raise ProviderUnavailable("XINGCHUANG_BASE_URL 不能包含查询参数或片段")
    if host == "localhost" or host.endswith(".localhost"):
        raise ProviderUnavailable("星创工坊地址不能指向本机")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        address = None
    if address is not None and not address.is_global:
        raise ProviderUnavailable("星创工坊地址不能指向私网或保留 IP")
    path = parsed.path.rstrip("/")
    if not path:
        path = "/api/v1"
    elif not path.endswith("/api/v1"):
        raise ProviderUnavailable("XINGCHUANG_BASE_URL 应以 /api/v1 结尾")
    return urlunsplit((parsed.scheme, parsed.netloc, path, "", ""))


def _safe_error(value: Any, api_key: str = "") -> str:
    message = str(value or "星创工坊请求失败").strip()
    if api_key:
        message = message.replace(api_key, "[REDACTED]")
    message = re.sub(r"Bearer\s+[A-Za-z0-9._:-]+", "Bearer [REDACTED]", message, flags=re.I)
    return message[:300]


def _resolution(req: GenerateRequest) -> str:
    return "1080P" if max(req.width, req.height) >= 1080 else "720P"


def _ratio(req: GenerateRequest) -> str:
    width = max(1, req.width)
    height = max(1, req.height)
    common = {
        (16, 9): "16:9",
        (9, 16): "9:16",
        (4, 3): "4:3",
        (3, 4): "3:4",
        (1, 1): "1:1",
    }
    for (ratio_width, ratio_height), label in common.items():
        if abs(width * ratio_height - height * ratio_width) <= 0.02 * height * ratio_width:
            return label
    divisor = math.gcd(width, height)
    return f"{width // divisor}:{height // divisor}"


def _model_kind(model: dict[str, Any]) -> str:
    for key in ("kind", "type", "category", "modality", "modalities"):
        value = model.get(key)
        if value:
            return json.dumps(value, ensure_ascii=False).lower()
    return ""


def _channel_entries(model: dict[str, Any]) -> list[dict[str, Any]]:
    raw = model.get("channels") or []
    capabilities = model.get("channelCapabilities") or {}
    statuses = model.get("channelStatuses") or {}
    if isinstance(raw, dict):
        items = [{"id": key, **(value if isinstance(value, dict) else {})} for key, value in raw.items()]
    elif isinstance(raw, list):
        items = raw
    else:
        items = []
    result = []
    for item in items:
        if isinstance(item, str):
            channel_id = item
            metadata: dict[str, Any] = {}
        elif isinstance(item, dict):
            metadata = item
            channel_id = str(item.get("id") or item.get("channel") or item.get("name") or "")
        else:
            continue
        if not channel_id:
            continue
        caps = metadata.get("capabilities") or capabilities.get(channel_id) or {}
        result.append({
            "id": channel_id,
            "label": str(metadata.get("label") or metadata.get("name") or channel_id),
            "status": str(metadata.get("status") or statuses.get(channel_id) or ""),
            "capabilities": caps if isinstance(caps, dict) else {},
        })
    return result


def _supports(capabilities: dict[str, Any], field: str, value: Any) -> bool:
    aliases = {
        "resolution": ("resolution", "resolutions"),
        "ratio": ("ratio", "ratios", "aspect_ratio", "aspect_ratios"),
        "duration": ("duration", "durations", "seconds"),
    }[field]
    for key in aliases:
        if key not in capabilities:
            continue
        allowed = capabilities[key]
        if isinstance(allowed, dict):
            allowed = allowed.get("values") or allowed.get("options") or []
        if not isinstance(allowed, (list, tuple, set)):
            allowed = [allowed]
        if field == "duration":
            return any(_as_float(item) == _as_float(value) for item in allowed)
        return any(str(item).lower() == str(value).lower() for item in allowed)
    return True


class XingchuangEngine(BaseEngine):
    """星创工坊统一 API 视频引擎。"""

    name = "xingchuang"
    kind = "cloud"
    capability = "both"

    def __init__(self, config: XingchuangConfig, transport: Optional[httpx.AsyncBaseTransport] = None):
        self.config = config
        self._transport = transport

    @classmethod
    def from_env(
        cls,
        model: str = "",
        channel: str = "",
        max_credits: Optional[float] = None,
        transport: Optional[httpx.AsyncBaseTransport] = None,
    ) -> "XingchuangEngine":
        return cls(XingchuangConfig.from_env(model, channel, max_credits), transport)

    def is_available(self) -> bool:
        try:
            self.config.validate_transport()
            return True
        except ProviderUnavailable:
            return False

    def describe(self) -> str:
        return "星创工坊统一 API：报价后异步生成视频，服务端下载结果"

    def _client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(
            timeout=self.config.request_timeout,
            follow_redirects=False,
            trust_env=True,
            transport=self._transport,
            headers={"Authorization": f"Bearer {self.config.api_key}"},
        )

    @staticmethod
    def _check_response(response: httpx.Response, api_key: str = "") -> None:
        if 300 <= response.status_code < 400:
            raise XingchuangAPIError(response.status_code, "星创工坊返回了不允许的重定向")
        if response.status_code >= 400:
            try:
                data = response.json()
                value = data.get("error") or data.get("message") or data
            except (ValueError, AttributeError):
                value = response.text
            raise XingchuangAPIError(response.status_code, _safe_error(value, api_key))

    async def _request(self, client: httpx.AsyncClient, method: str, path: str, **kwargs: Any) -> Any:
        try:
            response = await client.request(method, f"{self.config.base_url}{path}", **kwargs)
        except (httpx.TimeoutException, httpx.NetworkError) as exc:
            raise XingchuangNetworkError(_safe_error(exc, self.config.api_key)) from exc
        except httpx.RequestError as exc:
            raise XingchuangNetworkError("星创工坊网络连接失败") from exc
        self._check_response(response, self.config.api_key)
        if response.status_code == 204:
            return {}
        try:
            return response.json()
        except ValueError as exc:
            raise EngineError("星创工坊返回了无效 JSON") from exc

    async def _models(self, client: httpx.AsyncClient) -> list[dict[str, Any]]:
        data = await self._request(client, "GET", "/models")
        models = data.get("models") if isinstance(data, dict) else None
        if not isinstance(models, list):
            raise EngineError("星创工坊模型目录格式无效")
        return [item for item in models if isinstance(item, dict) and item.get("id")]

    async def public_catalog(self) -> list[dict[str, Any]]:
        self.config.validate_transport()
        async with self._client() as client:
            models = await self._models(client)
        catalog = []
        for model in models:
            catalog.append({
                "id": str(model["id"]),
                "name": str(model.get("name") or model.get("label") or model["id"]),
                "kind": _model_kind(model),
                "channels": _channel_entries(model),
            })
        return catalog

    async def status(self, include_models: bool = True) -> dict[str, Any]:
        result: dict[str, Any] = {
            "configured": False,
            "ready": False,
            "defaults": {
                "model": self.config.model,
                "channel": self.config.channel,
                "max_credits": self.config.max_credits,
            },
            "models": [],
        }
        try:
            self.config.validate_transport()
        except ProviderUnavailable as exc:
            result["message"] = str(exc)
            return result
        result["configured"] = True
        result["ready"] = math.isfinite(self.config.max_credits) and self.config.max_credits > 0
        if not result["ready"]:
            result["message"] = "请设置单段积分预算后使用星创工坊"
        if include_models:
            try:
                result["models"] = await self.public_catalog()
            except EngineError as exc:
                result["message"] = _safe_error(exc, self.config.api_key)
            if not result["models"]:
                result["ready"] = False
                result.setdefault("message", "星创工坊未返回可用模型，请检查 API Key 或新版接口")
        return result

    async def _resolve_channel(
        self,
        client: httpx.AsyncClient,
        req: GenerateRequest,
    ) -> tuple[str, str]:
        models = await self._models(client)
        kind = "image-video" if req.first_frame else "text-video"
        if self.config.model:
            candidates = [
                model for model in models
                if str(model.get("id")) == self.config.model
                and (not _model_kind(model) or "video" in _model_kind(model))
            ]
        else:
            candidates = [model for model in models if "video" in _model_kind(model)]
        if not candidates:
            target = self.config.model or "视频模型"
            raise ProviderUnavailable(f"星创工坊目录中没有可用的{target}")

        resolution = _resolution(req)
        ratio = _ratio(req)
        duration = max(1, min(round(req.duration_seconds), 30))
        best: Optional[tuple[int, str, str]] = None
        for model in candidates:
            for channel in _channel_entries(model):
                if self.config.channel and channel["id"] != self.config.channel:
                    continue
                caps = channel["capabilities"]
                if not all(_supports(caps, field, value) for field, value in (
                    ("resolution", resolution), ("ratio", ratio), ("duration", duration)
                )):
                    continue
                status = channel["status"].lower()
                score = 0 if any(word in status for word in ("offline", "disabled", "error", "不可用")) else 1
                if score > (best[0] if best else -1):
                    best = (score, str(model["id"]), channel["id"])
        if not best:
            raise EngineError(f"星创工坊没有支持 {resolution}、{ratio}、{duration} 秒的可用渠道")
        return best[1], best[2]

    async def _upload_asset(self, client: httpx.AsyncClient, path: Path) -> str:
        suffix = path.suffix.lower()
        limit = _ASSET_LIMITS.get(suffix)
        if not path.is_file() or limit is None:
            raise EngineError("星创工坊参考素材格式不受支持")
        size = path.stat().st_size
        if size <= 0 or size > limit:
            raise EngineError(f"星创工坊参考素材大小超限（最大 {limit // 1024 // 1024} MB）")
        content = await asyncio.to_thread(path.read_bytes)
        mime = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        data = await self._request(
            client, "POST", "/assets",
            files={"file": (path.name, content, mime)},
        )
        asset_id = data.get("id") if isinstance(data, dict) else None
        if not asset_id:
            raise EngineError("星创工坊素材上传响应缺少 ID")
        return str(asset_id)

    async def _quote(self, client: httpx.AsyncClient, payload: dict[str, Any]) -> dict[str, Any]:
        data = await self._request(client, "POST", "/quotes", json=payload)
        if not isinstance(data, dict):
            raise EngineError("星创工坊报价响应格式无效")
        try:
            credits = float(data.get("credits"))
        except (TypeError, ValueError) as exc:
            raise EngineError("星创工坊报价响应缺少有效积分") from exc
        if not math.isfinite(credits) or credits < 0:
            raise EngineError("星创工坊报价积分不能为负数或非有限值")
        raw_budget = data.get("maxCreditsRequired")
        if raw_budget is None or raw_budget == "":
            raw_budget = data.get("credits")
        try:
            required_budget = float(raw_budget)
        except (TypeError, ValueError) as exc:
            raise EngineError("星创工坊报价预算格式无效") from exc
        if not math.isfinite(required_budget) or required_budget < 0:
            raise EngineError("星创工坊报价预算格式无效")
        return data

    async def _submit(self, client: httpx.AsyncClient, payload: dict[str, Any], request_key: str) -> dict[str, Any]:
        if not _REQUEST_KEY.fullmatch(request_key):
            raise EngineError("星创工坊 requestKey 格式无效")
        last_error: Optional[EngineError] = None
        for attempt in range(3):
            try:
                data = await self._request(client, "POST", "/tasks", json=payload)
                if not isinstance(data, dict) or not data.get("id"):
                    raise EngineError("星创工坊任务响应缺少 ID")
                return data
            except XingchuangNetworkError as exc:
                last_error = exc
            except XingchuangAPIError as exc:
                if exc.status_code < 500:
                    raise
                last_error = exc
            if attempt < 2:
                await asyncio.sleep(2 ** attempt)
        raise EngineError(f"星创工坊任务提交失败: {_safe_error(last_error, self.config.api_key)}")

    async def _task(self, client: httpx.AsyncClient, task_id: str) -> dict[str, Any]:
        if not re.fullmatch(r"[A-Za-z0-9_.:-]+", task_id):
            raise EngineError("星创工坊任务 ID 格式无效")
        data = await self._request(client, "GET", f"/tasks/{quote(task_id, safe='')}")
        if not isinstance(data, dict):
            raise EngineError("星创工坊任务状态格式无效")
        return data

    async def _wait_task(
        self,
        client: httpx.AsyncClient,
        task_id: str,
        should_cancel: Optional[Callable[[], bool]],
        on_update: Optional[Callable[[dict[str, Any]], Awaitable[None]]],
        credits: float = 0.0,
    ) -> dict[str, Any]:
        loop = asyncio.get_running_loop()
        deadline = loop.time() + self.config.task_timeout
        last_status = ""
        while loop.time() < deadline:
            if should_cancel and should_cancel():
                raise EngineError(f"已停止本地等待；星创工坊任务 {task_id} 可能仍在运行")
            task = await self._task(client, task_id)
            status = str(task.get("status") or "").lower()
            if status and status != last_status:
                last_status = status
                if on_update:
                    await on_update({
                        "xingchuang_task_id": task_id,
                        "xingchuang_status": status,
                        "xingchuang_credits": credits,
                    })
            if status in _SUCCESS:
                return task
            if status in _FAILURE:
                detail = _safe_error(task.get("error") or task.get("message") or status, self.config.api_key)
                raise EngineError(f"星创工坊任务{status}: {detail}")
            if status and status not in _NONTERMINAL:
                raise EngineError(f"星创工坊返回未知任务状态: {_safe_error(status, self.config.api_key)}")
            await asyncio.sleep(self.config.poll_interval)
        raise EngineError(f"星创工坊任务 {task_id} 等待超时；可稍后继续查询")

    def _output_asset_id(self, output: dict[str, Any]) -> str:
        asset_id = output.get("id") or output.get("asset_id") or output.get("assetId")
        if asset_id:
            return str(asset_id)
        value = output.get("url") or output.get("content_url")
        if not value:
            raise EngineError("星创工坊任务结果缺少素材 ID 或下载地址")
        parsed = urlsplit(str(value))
        base = urlsplit(self.config.base_url)
        if parsed.scheme or parsed.netloc:
            if parsed.scheme != "https" or parsed.hostname != base.hostname or parsed.port != base.port:
                raise EngineError("星创工坊结果地址不受信任")
        match = re.search(r"/assets/([^/]+)/content/?$", parsed.path)
        if not match or not re.fullmatch(r"[A-Za-z0-9_.:-]+", match.group(1)):
            raise EngineError("星创工坊结果下载地址格式无效")
        return match.group(1)

    async def _open_stream(self, client: httpx.AsyncClient, url: str) -> httpx.Response:
        """打开下载流。素材内容经 307 跳转到对象存储签名 URL：
        仅允许 HTTPS 跳转，且跳转后不携带 Authorization（签名 URL 自带鉴权，防止密钥外泄）。"""
        request = client.build_request("GET", url)
        for _ in range(4):
            try:
                response = await client.send(request, stream=True)
            except (httpx.TimeoutException, httpx.NetworkError) as exc:
                raise XingchuangNetworkError(_safe_error(exc, self.config.api_key)) from exc
            if not 300 <= response.status_code < 400:
                return response
            location = response.headers.get("location", "")
            await response.aclose()
            target = urlsplit(urljoin(str(request.url), location))
            if target.scheme != "https" or not target.netloc:
                raise EngineError("星创工坊下载地址重定向到不受信任的地址")
            request = client.build_request("GET", urlunsplit(target))
            request.headers.pop("Authorization", None)
        raise EngineError("星创工坊下载地址重定向次数过多")

    async def _download(
        self,
        client: httpx.AsyncClient,
        task: dict[str, Any],
        output_dir: Path,
        output_name: str,
    ) -> Path:
        outputs = task.get("outputs") or []
        if isinstance(outputs, dict):
            outputs = [outputs]
        output = next((item for item in outputs if isinstance(item, dict)), None)
        if output is None:
            raise EngineError("星创工坊任务成功但未返回输出素材")
        asset_id = self._output_asset_id(output)
        safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", Path(output_name).name).strip("._") or "xingchuang"
        output_dir.mkdir(parents=True, exist_ok=True)
        temporary = output_dir / f".{safe_name}.{uuid.uuid4().hex}.part"
        final = output_dir / f"{safe_name}.mp4"
        max_bytes = 2 * 1024 * 1024 * 1024
        written = 0
        try:
            response = await self._open_stream(client, f"{self.config.base_url}/assets/{quote(asset_id, safe='')}/content")
            try:
                self._check_response(response, self.config.api_key)
                content_type = response.headers.get("content-type", "").lower()
                suffix = ".mp4"
                if "webm" in content_type:
                    suffix = ".webm"
                elif "quicktime" in content_type:
                    suffix = ".mov"
                if suffix not in _VIDEO_SUFFIXES:
                    raise EngineError("星创工坊输出不是受支持的视频")
                final = output_dir / f"{safe_name}{suffix}"
                with temporary.open("wb") as handle:
                    async for chunk in response.aiter_bytes():
                        written += len(chunk)
                        if written > max_bytes:
                            raise EngineError("星创工坊输出文件超过安全大小限制")
                        handle.write(chunk)
            finally:
                await response.aclose()
            if written <= 0:
                raise EngineError("星创工坊输出文件为空")
            os.replace(temporary, final)
            return final
        finally:
            temporary.unlink(missing_ok=True)

    async def _result(
        self,
        client: httpx.AsyncClient,
        task: dict[str, Any],
        req: GenerateRequest,
        model: str,
        request_key: str,
        quote_data: dict[str, Any],
    ) -> ClipResult:
        output_dir = Path(req.output_dir) if req.output_dir else Path.cwd()
        path = await self._download(client, task, output_dir, req.output_name or req.task_id or "xingchuang")
        return ClipResult(
            video_path=path,
            engine=self.name,
            duration_seconds=float(req.duration_seconds),
            task_id=str(task.get("id") or ""),
            model=model,
            quality_report={
                "provider": self.name,
                "request_key": request_key,
                "credits": _as_float(quote_data.get("credits")),
                "amount_yuan": _as_float(quote_data.get("amountYuan")),
                "estimated": bool(quote_data.get("estimated")),
                "remote_status": str(task.get("status") or ""),
            },
        )

    async def generate(
        self,
        req: GenerateRequest,
        request_key: str,
        should_cancel: Optional[Callable[[], bool]] = None,
        on_update: Optional[Callable[[dict[str, Any]], Awaitable[None]]] = None,
    ) -> ClipResult:
        self.config.validate_generation()
        prompt = (req.prompt or "").strip()
        if not prompt:
            raise EngineError("星创工坊生成提示词不能为空")
        async with self._client() as client:
            model, channel = await self._resolve_channel(client, req)
            refs = []
            if req.first_frame:
                refs.append(await self._upload_asset(client, Path(req.first_frame)))
            payload = {
                "kind": "image-video" if req.first_frame else "text-video",
                "model": model,
                "channel": channel,
                "prompt": prompt,
                "resolution": _resolution(req),
                "ratio": _ratio(req),
                "count": 1,
                "duration": max(1, min(round(req.duration_seconds), 30)),
                "refs": refs,
            }
            quote_data = await self._quote(client, payload)
            credits = _as_float(quote_data.get("credits"))
            required_budget = _as_float(quote_data.get("maxCreditsRequired")) or credits
            if credits > self.config.max_credits or required_budget > self.config.max_credits:
                raise EngineError(
                    f"报价 {credits:g} 积分，超过单段预算 {self.config.max_credits:g} 积分；未提交任务"
                )
            task_payload = {**payload, "quotedCredits": credits, "requestKey": request_key}
            if quote_data.get("estimated"):
                task_payload["maxCredits"] = self.config.max_credits
            submitted = await self._submit(client, task_payload, request_key)
            task_id = str(submitted["id"])
            if on_update:
                await on_update({
                    "xingchuang_request_key": request_key,
                    "xingchuang_task_id": task_id,
                    "xingchuang_status": str(submitted.get("status") or "queued"),
                    "xingchuang_credits": credits,
                })
            task = await self._wait_task(client, task_id, should_cancel, on_update, credits)
            return await self._result(client, task, req, model, request_key, quote_data)

    async def resume(
        self,
        req: GenerateRequest,
        task_id: str,
        request_key: str,
        should_cancel: Optional[Callable[[], bool]] = None,
        on_update: Optional[Callable[[dict[str, Any]], Awaitable[None]]] = None,
        credits: float = 0.0,
    ) -> ClipResult:
        self.config.validate_transport()
        async with self._client() as client:
            task = await self._wait_task(
                client, task_id, should_cancel, on_update, credits,
            )
            return await self._result(
                client, task, req, self.config.model, request_key,
                {"credits": credits},
            )

    def estimate_cost(self, req: GenerateRequest) -> float:
        return 0.0


def build_request_key(job_id: str, scene_id: int, attempt: int, req: GenerateRequest) -> str:
    frame = req.first_frame
    frame_marker = ""
    if frame and frame.is_file():
        stat = frame.stat()
        frame_marker = f"{frame.name}:{stat.st_size}:{stat.st_mtime_ns}"
    material = json.dumps({
        "job": job_id,
        "scene": scene_id,
        "attempt": attempt,
        "prompt": req.prompt,
        "frame": frame_marker,
        "width": req.width,
        "height": req.height,
        "duration": req.duration_seconds,
    }, ensure_ascii=False, sort_keys=True)
    digest = hashlib.sha256(material.encode("utf-8")).hexdigest()[:20]
    return f"lf-{job_id}-{scene_id}-{attempt}-{digest}"
