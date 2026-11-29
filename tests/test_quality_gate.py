"""质量门纯逻辑测试，不依赖外部成片或 ffprobe。"""
from pathlib import Path

import pytest

from quality.gate import GateConfig, QualityGate


@pytest.fixture
def gate(monkeypatch):
    quality_gate = QualityGate(GateConfig(min_file_size=1))
    monkeypatch.setattr(quality_gate, "probe", lambda path: {
        "streams": [{"codec_type": "video", "width": 1080, "height": 1920,
                     "avg_frame_rate": "24/1"}],
        "format": {"duration": "5.0", "size": "20000"},
    })
    monkeypatch.setattr(quality_gate, "count_frames", lambda path: 120)
    return quality_gate


async def test_valid_video_passes(gate):
    report = await gate.check_video(Path("sample.mp4"), expect_duration=5.0)
    assert report["passed"] is True
    assert report["duration"] == 5.0
    assert report["resolution"] == "1080x1920"


async def test_invalid_media_fails(gate, monkeypatch):
    monkeypatch.setattr(gate, "probe", lambda path: {"error": "不是视频"})
    report = await gate.check_video(Path("sample.png"), expect_duration=5.0)
    assert report["passed"] is False
    assert report["issues"] == ["不是视频"]


async def test_duration_mismatch_fails(gate, monkeypatch):
    monkeypatch.setattr(gate, "probe", lambda path: {
        "streams": [{"codec_type": "video", "width": 640, "height": 360,
                     "avg_frame_rate": "24/1"}],
        "format": {"duration": "2.0", "size": "20000"},
    })
    report = await gate.check_video(Path("short.mp4"), expect_duration=5.0)
    assert report["passed"] is False
    assert any("时长不达标" in issue for issue in report["issues"])
