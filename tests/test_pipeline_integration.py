"""工业化骨架端到端集成冒烟（mock 引擎，不真实生成）。"""
from pathlib import Path

from engines.base import BaseEngine, ClipResult, GenerateRequest
from engines.quality_loop import GenerationGate
from scheduler.cost import CostTracker
from scheduler.tasks import Task, TaskQueue

GOOD = Path("good.mp4")
BAD = Path("bad.png")


class MockCloudEngine(BaseEngine):
    def __init__(self, name: str, cost: float, fail_first: int = 0):
        self.name = name
        self.cost = cost
        self.calls = 0
        self.fail_first = fail_first

    async def generate(self, req):
        self.calls += 1
        path = BAD if self.calls <= self.fail_first else GOOD
        return ClipResult(video_path=path, engine=self.name, seed=req.seed, cost_usd=self.cost)

    def estimate_cost(self, req):
        return self.cost


async def test_pipeline_integration(fake_quality_gate):
    bad_forever = MockCloudEngine("bad_mock", cost=0.30, fail_first=99)
    good = MockCloudEngine("good_mock", cost=0.40)
    tracker = CostTracker(budget_usd=2.0, mode="cap")
    gate_a = GenerationGate([bad_forever, good], fake_quality_gate)
    gate_b = GenerationGate([good], fake_quality_gate)
    queue = TaskQueue(max_concurrency=2)
    clips = []

    async def make_scene(index: int, gate):
        async def run():
            req = GenerateRequest(prompt=f"scene {index} motion", duration_seconds=5.0,
                                  output_name=f"scene_{index}")
            estimate_id = tracker.estimate("mock_cloud", f"i2v scene {index}", 0.30)
            if not tracker.reserve(estimate_id):
                raise RuntimeError("预算不足")
            clip = await gate.generate(req)
            tracker.reconcile(estimate_id, clip.cost_usd)
            clips.append(clip)
        return run

    queue.submit(Task(id="scene-1", run=await make_scene(1, gate_a)))
    queue.submit(Task(id="scene-2", run=await make_scene(2, gate_b)))
    queue.submit(Task(id="scene-3", run=await make_scene(3, gate_b)))
    await queue.run()

    assert queue.progress()["done"] == 3
    assert len(clips) == 3
    assert all(clip.quality_report.get("passed") for clip in clips)
    assert bad_forever.calls == 2
    assert good.calls == 3
    switched = next(
        clip for clip in clips
        if clip.quality_report["retry_history"][0]["engine"] == "bad_mock"
    )
    history = switched.quality_report["retry_history"]
    assert [item["engine"] for item in history] == ["bad_mock", "bad_mock", "good_mock"]
    summary = tracker.summary()
    assert abs(summary["spent_usd"] - 1.20) < 1e-6
    assert summary["remaining_usd"] > 0.5
