from pathlib import Path
from types import SimpleNamespace

import pytest

from engines.base import GenerateRequest
from engines.wan import DEFAULT_FRAME_RATE, WAN_NEG, WanEngine, _wan_frame_count
from scripts import main
from scripts import video_engine


def test_wan_frame_count_uses_native_16fps_and_five_second_cap():
    assert _wan_frame_count(1.0) == 17
    assert _wan_frame_count(5.0) == 81
    assert _wan_frame_count(30.0) == 81
    assert _wan_frame_count(5.0) % 4 == 1


def test_wan_workflow_avoids_fake_upscale_and_prompt_conflict():
    engine = WanEngine()
    req = GenerateRequest(
        prompt="a warrior swings a sword, fast action, camera shakes",
        first_frame=Path("first.png"),
        width=512,
        height=896,
        duration_seconds=5,
        fps=16,
    )
    wf = engine._build_wan_workflow(req, seed=42, frames=81, width=512, height=896, uploaded="first.png")
    serialized = str(wf)

    assert "locked camera" not in serialized
    assert "subtle micro motion" not in serialized
    assert "UpscaleModelLoader" not in serialized
    assert "ImageUpscaleWithModel" not in serialized
    assert wf["vid"]["inputs"]["frame_rate"] == DEFAULT_FRAME_RATE == 32
    assert "overexposed" in WAN_NEG


@pytest.mark.asyncio
async def test_scene_quality_wrapper_rejects_static_image(monkeypatch, tmp_path):
    image = tmp_path / "static.png"
    image.write_bytes(b"not-a-video")
    scene = main.Scene(id=1, status="pending", video_path=str(image))
    job = SimpleNamespace(tts_enabled=False)

    async def fake_generate(*_args):
        scene.status = "done"

    monkeypatch.setattr(main, "_generate_scene", fake_generate)
    monkeypatch.setattr(video_engine, "_scene_target_seconds", lambda *_args: 5.0)

    with pytest.raises(main.SceneGenerationError, match="静态图片不能作为视频交付"):
        await main._generate_scene_with_quality(job, scene, tmp_path, {}, {})

    assert scene.status == "error"
