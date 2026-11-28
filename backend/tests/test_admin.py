"""Tes fase 1 dan 2: database, keamanan, autentikasi, dan pengaturan.

Tes ini sengaja tidak memuat model. App kecil hanya memasang admin_routes.
"""

from __future__ import annotations

import re
import sqlite3
import sys
import time
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
ROOT_DIR = BACKEND_DIR.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

import admin_routes  # noqa: E402
import db  # noqa: E402
import security  # noqa: E402

VALID_SETTINGS = {
    "threshold1": 60,
    "threshold2": 75,
    "calmHoldSeconds": 3,
    "confirmDelaySeconds": 3,
    "alarmRepeatSeconds": 10,
    "micGain": 2.5,
}


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("DB_PATH", str(tmp_path / "silentguard-test.db"))
    monkeypatch.setenv("ADMIN_USERNAME", "admin")
    monkeypatch.setenv("ADMIN_PASSWORD", "rahasia123")
    db.init_db()
    db.ensure_initial_admin()
    admin_routes.reset_login_attempts()
    admin_routes.reset_event_rate_limits()

    app = FastAPI()
    app.include_router(admin_routes.router)
    admin_routes.install_exception_handlers(app)
    with TestClient(app) as test_client:
        yield test_client


def login(client: TestClient, password: str = "rahasia123"):
    return client.post(
        "/auth/login",
        json={"username": "admin", "password": password},
    )


def test_default_settings_match_config_ts():
    config_text = (ROOT_DIR / "frontend" / "lib" / "config.ts").read_text(
        encoding="utf-8"
    )

    def read_number(name: str) -> float:
        match = re.search(
            rf"export const {name}\s*=\s*([0-9]+(?:\.[0-9]+)?);",
            config_text,
        )
        assert match is not None, f"Konstanta {name} tidak ditemukan di config.ts"
        return float(match.group(1))

    assert db.DEFAULT_SETTINGS["threshold1"] == int(read_number("DEFAULT_THRESHOLD_1"))
    assert db.DEFAULT_SETTINGS["threshold2"] == int(read_number("DEFAULT_THRESHOLD_2"))
    assert db.DEFAULT_SETTINGS["calmHoldSeconds"] == int(
        read_number("DEFAULT_CALM_HOLD_SECONDS")
    )
    assert db.DEFAULT_SETTINGS["confirmDelaySeconds"] == int(
        read_number("DEFAULT_CONFIRM_DELAY_SECONDS")
    )
    assert db.DEFAULT_SETTINGS["alarmRepeatSeconds"] == int(
        read_number("DEFAULT_ALARM_REPEAT_SECONDS")
    )
    assert db.DEFAULT_SETTINGS["micGain"] == read_number("DEFAULT_MIC_GAIN")
    assert admin_routes.MAX_MIC_GAIN == read_number("MAX_MIC_GAIN")


def test_password_hash_and_verify():
    stored = security.hash_password("rahasia123")
    assert stored.startswith("scrypt$")
    assert "rahasia123" not in stored
    assert security.verify_password("rahasia123", stored) is True
    assert security.verify_password("salah", stored) is False
    assert security.verify_password("rahasia123", "bukan-hash") is False


# Kolom tersimpan. Kolom `no` tidak disimpan karena dihitung saat tampil/ekspor.
CROWD_EVENT_COLUMNS = {
    "tanggal",
    "hari",
    "jam_mulai",
    "jam_selesai",
    "jam_puncak",
    "durasi_ramai_detik",
    "durasi_sangat_ramai_detik",
    "level_tertinggi",
    "skor_puncak",
    "skor_rata_rata",
    "alarm_1",
    "alarm_2",
    "jam_alarm_pertama",
    "detik_ke_alarm_pertama",
    "rms_dbfs_rata_rata",
    "rms_dbfs_maksimum",
    "status_kejadian",
    "ambang_1",
    "ambang_2",
    "mic_gain",
}


def test_schema_and_idempotent_init(client: TestClient):
    assert client is not None
    db.init_db()
    db.init_db()

    with sqlite3.connect(str(db.get_db_path())) as conn:
        tables = {
            str(row[0])
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table'"
            ).fetchall()
        }
        assert {"admins", "sessions", "settings", "crowd_events"} <= tables

        columns = {
            str(row[1])
            for row in conn.execute("PRAGMA table_info(crowd_events)").fetchall()
        }
        assert CROWD_EVENT_COLUMNS <= columns
        for internal in ("id", "started_at", "last_update_at", "event_token_hash"):
            assert internal in columns

        admin_total = conn.execute("SELECT COUNT(*) FROM admins").fetchone()[0]
        assert admin_total == 1

        settings_total = conn.execute("SELECT COUNT(*) FROM settings").fetchone()[0]
        assert settings_total == len(db.DEFAULT_SETTINGS)


def test_login_success_and_me(client: TestClient):
    response = login(client)
    assert response.status_code == 200
    assert response.json()["username"] == "admin"

    cookie_header = response.headers.get("set-cookie", "")
    assert "sg_session=" in cookie_header
    assert "HttpOnly" in cookie_header
    assert "SameSite=lax" in cookie_header
    assert "Path=/" in cookie_header

    me_response = client.get("/auth/me")
    assert me_response.status_code == 200
    assert me_response.json()["username"] == "admin"


def test_login_cookie_is_secure_behind_https(client: TestClient):
    response = client.post(
        "/auth/login",
        json={"username": "admin", "password": "rahasia123"},
        headers={"X-Forwarded-Proto": "https"},
    )
    assert response.status_code == 200
    assert "Secure" in response.headers.get("set-cookie", "")


def test_login_failure_does_not_reveal_username_or_password(client: TestClient):
    wrong_password = login(client, password="salah")
    assert wrong_password.status_code == 401
    assert wrong_password.json()["detail"] == "Username atau password salah."

    unknown_user = client.post(
        "/auth/login",
        json={"username": "tidak-ada", "password": "apa-saja"},
    )
    assert unknown_user.status_code == 401
    assert unknown_user.json()["detail"] == wrong_password.json()["detail"]


def test_login_rate_limit(client: TestClient):
    for _ in range(5):
        response = login(client, password="salah")
        assert response.status_code == 401

    blocked = login(client, password="salah")
    assert blocked.status_code == 429
    assert "Terlalu banyak percobaan login" in blocked.json()["detail"]


def test_admin_endpoint_requires_cookie(client: TestClient):
    response = client.get("/auth/me")
    assert response.status_code == 401
    assert "Sesi admin" in response.json()["detail"]


def test_logout_removes_session(client: TestClient):
    assert login(client).status_code == 200
    assert client.get("/auth/me").status_code == 200

    logout_response = client.post("/auth/logout")
    assert logout_response.status_code == 200
    assert client.get("/auth/me").status_code == 401


def test_settings_public_and_update_requires_admin(client: TestClient):
    public_response = client.get("/settings")
    assert public_response.status_code == 200
    payload = public_response.json()
    for key, value in VALID_SETTINGS.items():
        assert payload[key] == value
    assert payload["updated_at"]

    unauthorized = client.put("/settings", json=VALID_SETTINGS)
    assert unauthorized.status_code == 401


def test_update_and_reset_settings(client: TestClient):
    assert login(client).status_code == 200
    updated = {
        "threshold1": 55,
        "threshold2": 80,
        "calmHoldSeconds": 5,
        "confirmDelaySeconds": 2,
        "alarmRepeatSeconds": 15,
        "micGain": 3.2,
    }
    response = client.put("/settings", json=updated)
    assert response.status_code == 200
    for key, value in updated.items():
        assert response.json()[key] == value

    reset_response = client.post("/settings/reset")
    assert reset_response.status_code == 200
    for key, value in VALID_SETTINGS.items():
        assert reset_response.json()[key] == value


def test_settings_validation(client: TestClient):
    assert login(client).status_code == 200

    threshold_order = dict(VALID_SETTINGS, threshold1=80, threshold2=80)
    response = client.put("/settings", json=threshold_order)
    assert response.status_code == 422
    assert "Ambang Alarm 2" in response.json()["detail"]

    bad_step = dict(VALID_SETTINGS, micGain=2.55)
    response = client.put("/settings", json=bad_step)
    assert response.status_code == 422
    assert "kelipatan 0.1" in response.json()["detail"]

    out_of_range = dict(VALID_SETTINGS, threshold1=5)
    response = client.put("/settings", json=out_of_range)
    assert response.status_code == 422
    assert "Ambang Alarm 1" in response.json()["detail"]

    too_loud = dict(VALID_SETTINGS, micGain=5.1)
    response = client.put("/settings", json=too_loud)
    assert response.status_code == 422
    assert "Sensitivitas mikrofon" in response.json()["detail"]

    bad_type = dict(VALID_SETTINGS, threshold1="enam puluh")
    response = client.put("/settings", json=bad_type)
    assert response.status_code == 422
    assert "angka bulat" in response.json()["detail"]

    incomplete = dict(VALID_SETTINGS)
    incomplete.pop("calmHoldSeconds")
    response = client.put("/settings", json=incomplete)
    assert response.status_code == 422
    assert "tidak lengkap" in response.json()["detail"]

    low_gain = dict(VALID_SETTINGS, micGain=0.5)
    assert client.put("/settings", json=low_gain).status_code == 200

    max_gain = dict(VALID_SETTINGS, micGain=5.0)
    assert client.put("/settings", json=max_gain).status_code == 200


def create_event(
    client: TestClient,
    ambang_1: int = 60,
    ambang_2: int = 75,
    mic_gain: float = 2.5,
):
    return client.post(
        "/events",
        json={
            "ambang_1": ambang_1,
            "ambang_2": ambang_2,
            "mic_gain": mic_gain,
        },
    )


def patch_payload(**overrides):
    payload = {
        "level_tertinggi": "Menunggu",
        "skor_puncak": 0,
        "skor_rata_rata": 0.0,
        "durasi_ramai_detik": 0.0,
        "durasi_sangat_ramai_detik": 0.0,
        "alarm_1": 0,
        "alarm_2": 0,
        "peak_offset_s": 0,
        "first_alarm_offset_s": None,
        "rms_dbfs_rata_rata": None,
        "rms_dbfs_maksimum": None,
        "finished": False,
    }
    payload.update(overrides)
    return payload


def patch_event(client: TestClient, event_id: int, token: str, **overrides):
    return client.patch(
        f"/events/{event_id}",
        json=patch_payload(**overrides),
        headers={"X-Event-Token": token},
    )


def test_event_create_and_patch_cycle(client: TestClient):
    created = create_event(client)
    assert created.status_code == 200
    body = created.json()
    event_id = body["id"]
    token = body["update_token"]
    assert token
    assert body["status_kejadian"] == "Berlangsung"
    assert body["jam_mulai"]

    updated = patch_event(
        client,
        event_id,
        token,
        level_tertinggi="Peringatan 1",
        skor_puncak=68,
        skor_rata_rata=64.5,
        durasi_ramai_detik=4.2,
        durasi_sangat_ramai_detik=0.0,
        alarm_1=1,
        peak_offset_s=3,
        first_alarm_offset_s=1,
        rms_dbfs_rata_rata=-32.4,
        rms_dbfs_maksimum=-28.1,
    )
    assert updated.status_code == 200
    data = updated.json()
    assert data["status_kejadian"] == "Berlangsung"
    assert data["level_tertinggi"] == "Peringatan 1"
    assert data["detik_ke_alarm_pertama"] == 1
    assert data["jam_alarm_pertama"] is not None
    assert data["jam_puncak"] is not None
    assert data["skor_puncak"] == 68

    finished = patch_event(
        client,
        event_id,
        token,
        level_tertinggi="Peringatan 2",
        skor_puncak=82,
        skor_rata_rata=70.5,
        durasi_ramai_detik=8.0,
        durasi_sangat_ramai_detik=2.0,
        alarm_1=1,
        alarm_2=1,
        peak_offset_s=5,
        finished=True,
    )
    assert finished.status_code == 200
    assert finished.json()["status_kejadian"] == "Selesai"
    assert finished.json()["jam_selesai"] is not None

    closed = patch_event(client, event_id, token, finished=True)
    assert closed.status_code == 409
    assert "sudah ditutup" in closed.json()["detail"]


def test_event_token_is_required_and_must_match(client: TestClient):
    created = create_event(client).json()
    event_id = created["id"]

    missing = client.patch(f"/events/{event_id}", json=patch_payload())
    assert missing.status_code == 401
    assert "Token kejadian" in missing.json()["detail"]

    wrong = patch_event(client, event_id, "token-salah")
    assert wrong.status_code == 403
    assert "tidak cocok" in wrong.json()["detail"]


def test_event_level_and_durations_cannot_decrease(client: TestClient):
    created = create_event(client).json()
    event_id = created["id"]
    token = created["update_token"]

    assert patch_event(
        client,
        event_id,
        token,
        level_tertinggi="Peringatan 2",
        skor_puncak=80,
        durasi_ramai_detik=5.0,
        alarm_1=1,
    ).status_code == 200

    lower_level = patch_event(
        client,
        event_id,
        token,
        level_tertinggi="Menunggu",
        skor_puncak=80,
        durasi_ramai_detik=5.0,
        alarm_1=1,
    )
    assert lower_level.status_code == 422
    assert "tidak boleh turun" in lower_level.json()["detail"]

    lower_duration = patch_event(
        client,
        event_id,
        token,
        level_tertinggi="Peringatan 2",
        skor_puncak=80,
        durasi_ramai_detik=1.0,
        alarm_1=1,
    )
    assert lower_duration.status_code == 422
    assert "tidak boleh turun" in lower_duration.json()["detail"]


def test_event_validation_messages(client: TestClient):
    bad_threshold = client.post(
        "/events",
        json={"ambang_1": 80, "ambang_2": 80, "mic_gain": 2.5},
    )
    assert bad_threshold.status_code == 422
    assert "Ambang Alarm 2" in bad_threshold.json()["detail"]

    created = create_event(client).json()
    negative = patch_event(
        client,
        created["id"],
        created["update_token"],
        durasi_ramai_detik=-1,
    )
    assert negative.status_code == 422
    assert "tidak boleh negatif" in negative.json()["detail"]


def test_stale_event_becomes_interrupted(client: TestClient):
    created = create_event(client).json()
    event_id = created["id"]

    conn = db.connect()
    conn.execute(
        "UPDATE crowd_events SET last_update_at = ? WHERE id = ?",
        (int(time.time()) - 120, event_id),
    )
    conn.commit()
    conn.close()

    assert login(client).status_code == 200
    listing = client.get("/admin/events")
    assert listing.status_code == 200
    item = listing.json()["items"][0]
    assert item["status_kejadian"] == "Terputus"
    assert item["jam_selesai"] is not None

    patch = patch_event(client, event_id, created["update_token"], finished=True)
    assert patch.status_code == 409


def test_startup_marks_all_active_events_interrupted(client: TestClient):
    first = create_event(client).json()
    second = create_event(client).json()

    changed = db.mark_interrupted_events(only_stale=False)
    assert changed == 2

    assert db.get_crowd_event(first["id"])["status_kejadian"] == "Terputus"
    assert db.get_crowd_event(second["id"])["status_kejadian"] == "Terputus"


def test_admin_events_filter_and_pagination(client: TestClient):
    first = create_event(client).json()
    second = create_event(client).json()
    third = create_event(client).json()

    assert patch_event(
        client,
        first["id"],
        first["update_token"],
        level_tertinggi="Peringatan 1",
    ).status_code == 200
    assert patch_event(
        client,
        second["id"],
        second["update_token"],
        level_tertinggi="Peringatan 2",
    ).status_code == 200
    assert patch_event(
        client,
        third["id"],
        third["update_token"],
        finished=True,
    ).status_code == 200

    conn = db.connect()
    conn.execute(
        "UPDATE crowd_events SET tanggal = ? WHERE id = ?",
        ("2000-01-01", first["id"]),
    )
    conn.commit()
    conn.close()

    assert login(client).status_code == 200

    page_one = client.get("/admin/events?page_size=2")
    assert page_one.status_code == 200
    data = page_one.json()
    assert data["total"] == 3
    assert data["total_pages"] == 2
    assert len(data["items"]) == 2
    assert data["items"][0]["no"] == 1
    assert data["items"][1]["no"] == 2

    page_two = client.get("/admin/events?page_size=2&page=2")
    assert page_two.status_code == 200
    assert len(page_two.json()["items"]) == 1
    assert page_two.json()["items"][0]["no"] == 3

    by_level = client.get("/admin/events?level=Peringatan%202")
    assert by_level.status_code == 200
    assert by_level.json()["total"] == 1

    by_status = client.get("/admin/events?status=Selesai")
    assert by_status.status_code == 200
    assert by_status.json()["total"] == 1

    by_date = client.get("/admin/events?from=2000-01-01&to=2000-01-01")
    assert by_date.status_code == 200
    assert by_date.json()["total"] == 1

    bad_date = client.get("/admin/events?from=01-01-2000")
    assert bad_date.status_code == 422
    assert "YYYY-MM-DD" in bad_date.json()["detail"]

    bad_level = client.get("/admin/events?level=Ramai")
    assert bad_level.status_code == 422
    assert "Level kejadian" in bad_level.json()["detail"]


def test_export_csv_formats(client: TestClient):
    first = create_event(client).json()
    second = create_event(client).json()

    assert patch_event(
        client,
        first["id"],
        first["update_token"],
        level_tertinggi="Peringatan 1",
        skor_puncak=68,
        skor_rata_rata=64.5,
        durasi_ramai_detik=4.2,
        alarm_1=1,
        peak_offset_s=3,
        first_alarm_offset_s=1,
        rms_dbfs_rata_rata=-32.4,
        finished=True,
    ).status_code == 200
    assert patch_event(
        client,
        second["id"],
        second["update_token"],
        level_tertinggi="Peringatan 2",
        skor_puncak=82,
        skor_rata_rata=78.25,
        durasi_ramai_detik=6.5,
        durasi_sangat_ramai_detik=1.5,
        alarm_2=1,
        peak_offset_s=4,
        finished=True,
    ).status_code == 200

    unauthorized = client.get("/admin/events/export")
    assert unauthorized.status_code == 401

    assert login(client).status_code == 200

    csv_id = client.get("/admin/events/export")
    assert csv_id.status_code == 200
    assert csv_id.content.startswith(b"\xef\xbb\xbf")
    assert "text/csv" in csv_id.headers["content-type"]
    disposition = csv_id.headers["content-disposition"]
    assert re.search(
        r'silentguard-keramaian-\d{8}-\d{6}\.csv', disposition
    )
    text_id = csv_id.content.decode("utf-8-sig")
    lines_id = text_id.splitlines()
    assert len(lines_id) == 3
    assert lines_id[0].split(";") == admin_routes.EVENT_COLUMNS
    assert len(lines_id[0].split(";")) == 21
    assert lines_id[1].split(";")[0] == "1"
    assert lines_id[2].split(";")[0] == "2"
    assert "2,5" in text_id
    assert "4,2" in text_id

    csv_standard = client.get("/admin/events/export?format=csv")
    assert csv_standard.status_code == 200
    text_standard = csv_standard.content.decode("utf-8-sig")
    lines_standard = text_standard.splitlines()
    assert lines_standard[0].split(",") == admin_routes.EVENT_COLUMNS
    assert "2.5" in text_standard
    assert "4.2" in text_standard

    bad_format = client.get("/admin/events/export?format=xlsx")
    assert bad_format.status_code == 422
    assert "csv_id" in bad_format.json()["detail"]


def test_event_create_rate_limit(client: TestClient):
    for _ in range(admin_routes.EVENT_MAX_REQUESTS):
        assert create_event(client).status_code == 200

    blocked = create_event(client)
    assert blocked.status_code == 429
    assert "Terlalu banyak permintaan kejadian" in blocked.json()["detail"]


def test_rms_dbfs_sine_wave():
    import numpy as np

    from main import compute_rms_dbfs

    sample_rate = 22050
    duration_s = 1.0
    t = np.arange(int(sample_rate * duration_s), dtype=np.float32) / sample_rate
    samples = np.sin(2 * np.pi * 440.0 * t).astype(np.float32)
    value = compute_rms_dbfs(samples)
    assert abs(value - (-3.01)) <= 0.05
