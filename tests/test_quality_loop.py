"""质量门闭环测试：一次过门 / 换seed重试后过门 / 全失败显式返回。"""
from pathlib import Path

from engines.base import BaseEngine, ClipResult, GenerateRequest
from engines.quality_loop import GenerationGate

GOOD_VIDEO = Path("good.mp4")
BAD_VIDEO = Path("bad.png")


class MockEngine(BaseEngine):
    def __init__(self, name: str, fail_first: int = 0, bad_path: Path | None = None):
        self.name = name
        self.calls = 0
        self.fail_first = fail_first
        self.bad_path = bad_path

    async def generate(self, req):
        self.calls += 1
        if self.calls <= self.fail_first and self.bad_path:
            return ClipResult(video_path=self.bad_path, engine=self.name, seed=req.seed)
        return ClipResult(video_path=GOOD_VIDEO, engine=self.name, seed=req.seed)


async def test_pass_first_try(fake_quality_gate):
    eng = MockEngine("mock_good")
    gate = GenerationGate([eng], fake_quality_gate)
    clip = await gate.generate(GenerateRequest(prompt="test", duration_seconds=5.0))
    assert clip.quality_report["passed"] is True
    assert eng.calls == 1


async def test_retry_reseed(fake_quality_gate):
    eng = MockEngine("mock_flaky", fail_first=1, bad_path=BAD_VIDEO)
    gate = GenerationGate([eng], fake_quality_gate)
    clip = await gate.generate(GenerateRequest(prompt="test", duration_seconds=5.0))
    assert eng.calls == 2
    assert clip.quality_report["passed"] is True
    history = clip.quality_report["retry_history"]
    assert history[0]["passed"] is False and history[1]["passed"] is True


async def test_all_fail(fake_quality_gate):
    eng = MockEngine("mock_always_bad", fail_first=99, bad_path=BAD_VIDEO)
    gate = GenerationGate([eng], fake_quality_gate)
    clip = await gate.generate(GenerateRequest(prompt="test", duration_seconds=5.0))
    assert clip.quality_report["passed"] is False
    assert len(clip.quality_report["retry_history"]) == 3
