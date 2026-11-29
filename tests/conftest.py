from pathlib import Path

import pytest


class FakeQualityGate:
    async def check_video(self, path: Path, expect_duration=None):
        passed = Path(path).suffix.lower() != ".png"
        return {
            "passed": passed,
            "path": str(path),
            "issues": [] if passed else ["不是有效视频"],
            "checks": {"technical": {"passed": passed}},
        }


@pytest.fixture
def fake_quality_gate():
    return FakeQualityGate()
