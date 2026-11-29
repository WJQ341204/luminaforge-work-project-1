import json
from pathlib import Path
from types import SimpleNamespace

import httpx
import pytest

from engines.base import ClipResult, EngineError, GenerateRequest
from engines import xingchuang
from engines.xingchuang import XingchuangConfig, XingchuangEngine


BASE_URL = "https://studio.example.com/api/v1"
API_KEY = "test-secret-key"


def config(**overrides):
    values = {
        "base_url": BASE_URL,
        "api_key": API_KEY,
        "model": "video-model",
        "channel": "channel-1",
        "max_credits": 100.0,
        "poll_interval": 0.01,
        "task_timeout": 5.0,
    }
    values.update(overrides)
    return XingchuangConfig(**values)


def request(tmp_path, first_frame=None):
    return GenerateRequest(
        prompt="A cinematic camera move through a rainy city",
        first_frame=first_frame,
        width=960,
        height=1728,
        duration_seconds=5,
        output_dir=tmp_path,
        output_name="scene_001",
        task_id="job-scene",
    )


def models_payload():
    return {
        "models": [{
            "id": "video-model",
            "name": "Video Model",
            "kind": "text-video",
            "channels": [{"id": "channel-1", "label": "主渠道", "status": "顺畅"}],
            "channelCapabilities": {
                "channel-1": {
                    "resolutions": ["1080P"],
                    "ratios": ["9:16"],
                    "durations": [5],
                },
            },
        }],
    }


def test_config_rejects_insecure_or_private_base_urls():
    with pytest.raises(xingchuang.ProviderUnavailable):
        config(base_url="http://studio.example.com/api/v1").validate_transport()
    with pytest.raises(xingchuang.ProviderUnavailable):
        config(base_url="https://127.0.0.1/api/v1").validate_transport()
    with pytest.raises(xingchuang.ProviderUnavailable):
        config(api_key="").validate_transport()
    with pytest.raises(xingchuang.ProviderUnavailable):
        config(base_url="https://user:pass@studio.example.com/api/v1").validate_transport()
    assert config(base_url="https://studio.example.com").validate_transport() is None


async def test_generate_quotes_submits_polls_and_downloads(tmp_path, monkeypatch):
    submitted = {}
    downloads = []

    async def handler(request):
        assert request.headers["authorization"] == f"Bearer {API_KEY}"
        path = request.url.path
        if path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if path.endswith("/quotes"):
            return httpx.Response(200, json={"credits": 12.5, "amountYuan": 1.25, "estimated": False})
        if path.endswith("/tasks") and request.method == "POST":
            submitted.update(json.loads(request.content))
            return httpx.Response(200, json={"id": "task-1", "status": "queued"})
        if path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={
                "id": "task-1",
                "status": "succeeded",
                "outputs": [{"id": "asset-1", "url": "/api/v1/assets/asset-1/content"}],
            })
        if path.endswith("/assets/asset-1/content"):
            downloads.append(path)
            return httpx.Response(200, content=b"fake-video", headers={"content-type": "video/mp4"})
        raise AssertionError(f"unexpected request: {request.method} {request.url}")

    async def no_sleep(_):
        return None

    monkeypatch.setattr(xingchuang.asyncio, "sleep", no_sleep)
    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    result = await engine.generate(request(tmp_path), "lf-job-1-1-abcdef")

    assert result.engine == "xingchuang"
    assert result.task_id == "task-1"
    assert result.model == "video-model"
    assert result.video_path.read_bytes() == b"fake-video"
    assert submitted["kind"] == "text-video"
    assert submitted["quotedCredits"] == 12.5
    assert submitted["requestKey"] == "lf-job-1-1-abcdef"
    assert submitted["ratio"] == "9:16"
    assert downloads == ["/api/v1/assets/asset-1/content"]


async def test_submit_timeout_reuses_identical_request_key_and_payload(tmp_path, monkeypatch):
    task_bodies = []

    async def handler(request):
        path = request.url.path
        if path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if path.endswith("/quotes"):
            return httpx.Response(200, json={"credits": 10, "estimated": False})
        if path.endswith("/tasks"):
            task_bodies.append(request.content)
            if len(task_bodies) == 1:
                raise httpx.ReadTimeout("timeout", request=request)
            return httpx.Response(200, json={"id": "task-1", "status": "queued"})
        if path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={
                "id": "task-1", "status": "succeeded", "outputs": [{"id": "asset-1"}],
            })
        if path.endswith("/assets/asset-1/content"):
            return httpx.Response(200, content=b"video", headers={"content-type": "video/mp4"})
        raise AssertionError(request.url)

    async def no_sleep(_):
        return None

    monkeypatch.setattr(xingchuang.asyncio, "sleep", no_sleep)
    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    await engine.generate(request(tmp_path), "lf-job-1-1-abcdef")

    assert len(task_bodies) == 2
    assert task_bodies[0] == task_bodies[1]
    assert json.loads(task_bodies[0])["requestKey"] == "lf-job-1-1-abcdef"


async def test_budget_prevents_submission_and_estimated_quote_sets_cap(tmp_path, monkeypatch):
    submitted = []

    async def handler(request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if request.url.path.endswith("/quotes"):
            return httpx.Response(200, json={"credits": 12, "estimated": True, "maxCreditsRequired": 15})
        if request.url.path.endswith("/tasks"):
            submitted.append(json.loads(request.content))
            return httpx.Response(200, json={"id": "task-1", "status": "queued"})
        if request.url.path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={"id": "task-1", "status": "succeeded", "outputs": [{"id": "asset-1"}]})
        if request.url.path.endswith("/assets/asset-1/content"):
            return httpx.Response(200, content=b"video", headers={"content-type": "video/mp4"})
        raise AssertionError(request.url)

    async def no_sleep(_):
        return None

    monkeypatch.setattr(xingchuang.asyncio, "sleep", no_sleep)
    low_budget = XingchuangEngine(config(max_credits=11), httpx.MockTransport(handler))
    with pytest.raises(EngineError, match="未提交任务"):
        await low_budget.generate(request(tmp_path / "low"), "lf-job-1-1-abcdef")
    assert submitted == []

    engine = XingchuangEngine(config(max_credits=20), httpx.MockTransport(handler))
    await engine.generate(request(tmp_path / "ok"), "lf-job-1-1-abcdef")
    assert submitted[0]["maxCredits"] == 20


async def test_untrusted_result_url_is_never_downloaded(tmp_path, monkeypatch):
    requested = []

    async def handler(request):
        requested.append(str(request.url))
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if request.url.path.endswith("/quotes"):
            return httpx.Response(200, json={"credits": 1, "estimated": False})
        if request.url.path.endswith("/tasks"):
            return httpx.Response(200, json={"id": "task-1", "status": "queued"})
        if request.url.path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={
                "id": "task-1", "status": "succeeded",
                "outputs": [{"url": "https://evil.example/steal-key"}],
            })
        raise AssertionError(request.url)

    async def no_sleep(_):
        return None

    monkeypatch.setattr(xingchuang.asyncio, "sleep", no_sleep)
    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    with pytest.raises(EngineError, match="不受信任"):
        await engine.generate(request(tmp_path), "lf-job-1-1-abcdef")
    assert not any("evil.example" in url for url in requested)


async def test_status_and_errors_never_expose_api_key():
    model_requests = 0

    async def handler(request):
        nonlocal model_requests
        if request.url.path.endswith("/models"):
            model_requests += 1
            if model_requests == 1:
                return httpx.Response(200, json=models_payload())
        return httpx.Response(401, json={"error": f"invalid {API_KEY}"})

    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    status = await engine.status()
    assert API_KEY not in json.dumps(status)
    with pytest.raises(EngineError) as exc:
        await engine.public_catalog()
    assert API_KEY not in str(exc.value)


async def test_image_to_video_uploads_authenticated_reference(tmp_path, monkeypatch):
    frame = tmp_path / "reference.png"
    frame.write_bytes(b"image")
    submitted = {}

    async def handler(request):
        assert request.headers["authorization"] == f"Bearer {API_KEY}"
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if request.url.path.endswith("/assets"):
            assert b'name="file"' in request.content
            return httpx.Response(200, json={"id": "reference-1"})
        if request.url.path.endswith("/quotes"):
            return httpx.Response(200, json={"credits": 8, "estimated": False})
        if request.url.path.endswith("/tasks"):
            submitted.update(json.loads(request.content))
            return httpx.Response(200, json={"id": "task-1", "status": "queued"})
        if request.url.path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={"id": "task-1", "status": "succeeded", "outputs": [{"id": "asset-1"}]})
        if request.url.path.endswith("/assets/asset-1/content"):
            return httpx.Response(200, content=b"video", headers={"content-type": "video/mp4"})
        raise AssertionError(request.url)

    async def no_sleep(_):
        return None

    monkeypatch.setattr(xingchuang.asyncio, "sleep", no_sleep)
    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    await engine.generate(request(tmp_path / "output", frame), "lf-job-1-1-abcdef")

    assert submitted["kind"] == "image-video"
    assert submitted["refs"] == ["reference-1"]


async def test_resume_never_quotes_or_resubmits_paid_task(tmp_path):
    requested = []

    async def handler(request):
        requested.append((request.method, request.url.path))
        if request.url.path.endswith("/tasks/task-1"):
            return httpx.Response(200, json={"id": "task-1", "status": "succeeded", "outputs": [{"id": "asset-1"}]})
        if request.url.path.endswith("/assets/asset-1/content"):
            return httpx.Response(200, content=b"video", headers={"content-type": "video/mp4"})
        raise AssertionError(request.url)

    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    result = await engine.resume(request(tmp_path), "task-1", "lf-job-1-1-abcdef", credits=12.5)

    assert result.video_path.read_bytes() == b"video"
    assert result.quality_report["credits"] == 12.5
    assert not any(path.endswith("/quotes") for _, path in requested)
    assert not any(method == "POST" for method, _ in requested)


async def test_provider_status_endpoint_redacts_configuration_errors(monkeypatch):
    from scripts import main

    def fail_from_env(cls, **kwargs):
        raise EngineError(f"configuration failure: {API_KEY}")

    monkeypatch.setattr(xingchuang.XingchuangEngine, "from_env", classmethod(fail_from_env))
    response = await main.xingchuang_provider_status()

    assert response["configured"] is False
    assert response["ready"] is False
    assert response["models"] == []
    assert API_KEY not in json.dumps(response)


@pytest.mark.parametrize("quote", [
    {"credits": 1, "maxCreditsRequired": "invalid"},
    {"credits": "invalid"},
])
async def test_invalid_quote_budget_prevents_submission(tmp_path, quote):
    submitted = []

    async def handler(request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json=models_payload())
        if request.url.path.endswith("/quotes"):
            return httpx.Response(200, json=quote)
        if request.url.path.endswith("/tasks"):
            submitted.append(request)
        raise AssertionError(request.url)

    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    with pytest.raises(EngineError, match="报价"):
        await engine.generate(request(tmp_path), "lf-job-1-1-abcdef")
    assert submitted == []


async def test_cloud_cancel_does_not_interrupt_comfyui(monkeypatch):
    from scripts import main

    job = SimpleNamespace(video_mode="xingchuang_t2v", cancel_flag=False)
    interrupted = False
    saved = False

    async def interrupt():
        nonlocal interrupted
        interrupted = True

    async def save(_):
        nonlocal saved
        saved = True

    monkeypatch.setattr(main, "_get_job", lambda job_id: job)
    monkeypatch.setattr(main.comfyui, "interrupt", interrupt)
    monkeypatch.setattr(main.JobStorage, "save", save)
    response = await main.cancel_generation("job1")

    assert job.cancel_flag is True
    assert saved is True
    assert interrupted is False
    assert response["remote_cancel_supported"] is False


async def test_dispatch_persists_progress_without_touching_comfyui(tmp_path, monkeypatch):
    from scripts import video_engine

    frame = tmp_path / "frame.png"
    frame.write_bytes(b"image")
    saved = []

    class FakeEngine:
        @classmethod
        def from_env(cls, **kwargs):
            return cls()

        async def generate(self, req, request_key, should_cancel=None, on_update=None):
            await on_update({
                "xingchuang_request_key": request_key,
                "xingchuang_task_id": "task-1",
                "xingchuang_status": "queued",
                "xingchuang_credits": 10,
            })
            output = tmp_path / "cloud.mp4"
            output.write_bytes(b"video")
            return ClipResult(
                video_path=output,
                engine="xingchuang",
                task_id="task-1",
                model="video-model",
                quality_report={"credits": 10},
            )

    async def save_job(job):
        saved.append(job)

    monkeypatch.setattr(xingchuang.XingchuangEngine, "from_env", FakeEngine.from_env)
    job = SimpleNamespace(
        id="job1", video_mode="xingchuang_t2v", cancel_flag=False,
        xingchuang_model="video-model", xingchuang_channel="channel-1", xingchuang_max_credits=20,
    )
    scene = SimpleNamespace(
        id=1, duration="5s", video_prompt="cinematic motion", image_path="__T2V_SKIPPED__",
        generation_attempt=0, xingchuang_request_key="", xingchuang_task_id="",
        xingchuang_status="", xingchuang_credits=0,
    )
    result = await video_engine._xingchuang(
        scene, tmp_path, job,
        {"vid_base_prompt": "cinematic motion", "save_job": save_job},
    )

    assert Path(result).read_bytes() == b"video"
    assert scene.xingchuang_task_id == "task-1"
    assert scene.xingchuang_status == "succeeded"
    assert scene.generation_attempt == 1
    assert len(saved) >= 2


async def test_download_follows_https_redirect_without_api_key(tmp_path):
    seen = []

    async def handler(request):
        url = str(request.url)
        if url.endswith("/assets/asset-1/content"):
            assert request.headers["authorization"] == f"Bearer {API_KEY}"
            seen.append("api")
            return httpx.Response(307, headers={
                "location": "https://cdn.example.com/private/asset-1.mp4?sig=abc",
            })
        if url.startswith("https://cdn.example.com/"):
            assert "authorization" not in request.headers
            seen.append("cdn")
            return httpx.Response(200, content=b"fake-video", headers={"content-type": "video/mp4"})
        raise AssertionError(f"unexpected request: {url}")

    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    async with engine._client() as client:
        path = await engine._download(client, {"outputs": [{"id": "asset-1"}]}, tmp_path, "scene_001")
    assert path.read_bytes() == b"fake-video"
    assert seen == ["api", "cdn"]


async def test_download_rejects_insecure_redirect(tmp_path):
    async def handler(request):
        return httpx.Response(307, headers={"location": "http://cdn.example.com/private/asset-1.mp4"})

    engine = XingchuangEngine(config(), httpx.MockTransport(handler))
    async with engine._client() as client:
        with pytest.raises(EngineError, match="不受信任"):
            await engine._download(client, {"outputs": [{"id": "asset-1"}]}, tmp_path, "scene_001")
    assert not list(tmp_path.glob("*.mp4"))
