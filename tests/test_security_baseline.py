import json
import os
import subprocess
import sys
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.models import JobState
from scripts import storage
import scripts.main as main

ROOT = Path(__file__).resolve().parent.parent


def test_job_secrets_are_excluded_from_serialization():
    job = JobState(id="job", deepseek_key="deepseek-secret", kling_api_key="kling-secret")
    dumped = job.model_dump()
    assert "deepseek_key" not in dumped
    assert "kling_api_key" not in dumped
    assert "deepseek-secret" not in job.model_dump_json()
    assert "kling-secret" not in job.model_dump_json()


async def test_storage_never_persists_or_exports_secrets(tmp_path):
    db_path = tmp_path / "jobs.db"
    store = storage.Storage(db_path)
    await store.initialize()
    try:
        job = JobState(id="job", novel_title="demo", deepseek_key="deepseek-secret",
                       kling_api_key="kling-secret")
        await store.save(job)
        raw = store._conn.execute("SELECT data FROM jobs WHERE job_id = ?", ("job",)).fetchone()[0]
        assert "deepseek-secret" not in raw and "kling-secret" not in raw
        assert "deepseek_key" not in json.loads(raw)
        exported = await store.export_job("job")
        assert "deepseek_key" not in exported and "kling_api_key" not in exported

        store._conn.execute(
            "INSERT INTO archive (job_id, data, novel_title, archived_at) VALUES (?, ?, ?, ?)",
            ("legacy", json.dumps({"id": "legacy", "deepseek_key": "legacy-secret",
                                   "kling_api_key": "legacy-secret"}), "legacy", 1),
        )
    finally:
        await store.close()

    migrated = storage.Storage(db_path)
    await migrated.initialize()
    try:
        raw = migrated._conn.execute("SELECT data FROM archive WHERE job_id = 'legacy'").fetchone()[0]
        assert "legacy-secret" not in raw
        assert "deepseek_key" not in json.loads(raw)
    finally:
        await migrated.close()


def test_public_output_is_disabled_and_media_is_validated(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "OUTPUT_DIR", tmp_path)
    media = tmp_path / "clip.mp4"
    media.write_bytes(b"test-media")
    database = tmp_path / "luminaforge.db"
    database.write_bytes(b"sqlite-secret")
    outside = tmp_path.parent / "outside.mp4"
    outside.write_bytes(b"outside")

    client = TestClient(main.app)
    assert client.get("/output/luminaforge.db").status_code == 404
    assert client.get("/api/media/luminaforge.db").status_code == 404
    response = client.get("/api/media/clip.mp4")
    assert response.status_code == 200
    assert response.content == b"test-media"
    assert response.headers["x-content-type-options"] == "nosniff"
    with pytest.raises(HTTPException) as exc:
        main._resolve_output_media(str(outside))
    assert exc.value.status_code == 403


def test_launcher_config_and_upload_names_do_not_expose_secrets():
    public = main._public_launcher_config({"api_key": "secret", "port": 8190})
    assert public == {"port": 8190, "api_key_configured": True}
    first = main._upload_filename("../../face.png", main.IMAGE_SUFFIXES)
    second = main._upload_filename("face.png", main.IMAGE_SUFFIXES)
    assert first != second
    assert Path(first).name == first and first.endswith(".png")
    with pytest.raises(HTTPException):
        main._upload_filename("payload.exe", main.IMAGE_SUFFIXES)


def test_local_proxy_bypass_removes_unsupported_bracket_entry(monkeypatch):
    monkeypatch.setenv("NO_PROXY", "[::1],internal.example")
    monkeypatch.setenv("no_proxy", "[::1],internal.example")
    main._ensure_local_proxy_bypass()
    entries = os.environ["NO_PROXY"].split(",")
    assert "[::1]" not in entries
    assert "internal.example" in entries
    assert {"127.0.0.1", "localhost", "::1"}.issubset(entries)


def test_wan5b_input_path_uses_relocated_comfyui(tmp_path):
    env = dict(os.environ)
    env["COMFYUI_PATH"] = str(tmp_path / "ComfyUI")
    env.pop("COMFYUI_INPUT_DIR", None)
    result = subprocess.run(
        [sys.executable, "-c", "from engines.wan5b import COMFY_INPUT; print(COMFY_INPUT)"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        check=True,
    )
    assert Path(result.stdout.strip()).resolve() == (tmp_path / "ComfyUI" / "input").resolve()
