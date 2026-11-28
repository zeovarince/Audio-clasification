"""Router admin untuk autentikasi dan pengaturan SilentGuard Lab."""

from __future__ import annotations

import csv
import hmac
import io
import math
import threading
import time
from datetime import date as date_type
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    Query,
    Request,
    Response,
    status,
)
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, StrictInt, model_validator

import db
from security import (
    hash_event_token,
    hash_session_token,
    new_event_token,
    new_session_token,
    verify_password,
)

router = APIRouter()

SESSION_COOKIE = "sg_session"
SESSION_HOURS = 12
LOGIN_MAX_FAILURES = 5
LOGIN_WINDOW_SECONDS = 5 * 60

# Batas gain mengikuti audio-capture.ts. Slider UI memakai minimum 1.0,
# sedangkan klien masih bisa mengirim 0.5 seperti perilaku audio-capture.
MIN_MIC_GAIN = 0.5
MAX_MIC_GAIN = 5.0

_login_failures: dict[str, list[float]] = {}
_login_lock = threading.Lock()

EVENT_MAX_REQUESTS = 30
EVENT_WINDOW_SECONDS = 60
_event_requests: dict[str, list[float]] = {}
_event_lock = threading.Lock()

EVENT_COLUMNS = [
    "no",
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
]

LEVEL_RANK = {"Menunggu": 0, "Peringatan 1": 1, "Peringatan 2": 2}


class LoginPayload(BaseModel):
    username: str = Field(min_length=1, max_length=100)
    password: str = Field(min_length=1, max_length=200)


class SettingsPayload(BaseModel):
    threshold1: StrictInt
    threshold2: StrictInt
    calmHoldSeconds: StrictInt
    confirmDelaySeconds: StrictInt
    alarmRepeatSeconds: StrictInt
    micGain: float

    @model_validator(mode="after")
    def validate_rules(self) -> "SettingsPayload":
        if not 10 <= self.threshold1 <= 100:
            raise ValueError("Ambang Alarm 1 harus antara 10 sampai 100.")
        if not 10 <= self.threshold2 <= 100:
            raise ValueError("Ambang Alarm 2 harus antara 10 sampai 100.")
        if self.threshold2 <= self.threshold1:
            raise ValueError("Ambang Alarm 2 harus lebih besar dari Ambang Alarm 1.")
        if not 1 <= self.calmHoldSeconds <= 30:
            raise ValueError("Waktu tenang harus antara 1 sampai 30 detik.")
        if not 0 <= self.confirmDelaySeconds <= 30:
            raise ValueError("Jeda konfirmasi harus antara 0 sampai 30 detik.")
        if not 5 <= self.alarmRepeatSeconds <= 60:
            raise ValueError("Pengulangan alarm harus antara 5 sampai 60 detik.")
        if not MIN_MIC_GAIN <= self.micGain <= MAX_MIC_GAIN:
            raise ValueError(
                f"Sensitivitas mikrofon harus antara {MIN_MIC_GAIN} sampai "
                f"{MAX_MIC_GAIN}."
            )
        if abs(round(self.micGain, 1) - self.micGain) > 1e-9:
            raise ValueError("Sensitivitas mikrofon harus kelipatan 0.1.")
        return self


def _finite(value: float) -> float:
    if not math.isfinite(value):
        raise ValueError("Nilai pengaturan harus berupa angka yang valid.")
    return value


class EventCreatePayload(BaseModel):
    ambang_1: StrictInt
    ambang_2: StrictInt
    mic_gain: float

    @model_validator(mode="after")
    def validate_rules(self) -> "EventCreatePayload":
        if not 10 <= self.ambang_1 <= 100:
            raise ValueError("Ambang Alarm 1 harus antara 10 sampai 100.")
        if not 10 <= self.ambang_2 <= 100:
            raise ValueError("Ambang Alarm 2 harus antara 10 sampai 100.")
        if self.ambang_2 <= self.ambang_1:
            raise ValueError("Ambang Alarm 2 harus lebih besar dari Ambang Alarm 1.")
        _finite(self.mic_gain)
        if not MIN_MIC_GAIN <= self.mic_gain <= MAX_MIC_GAIN:
            raise ValueError(
                f"Sensitivitas mikrofon harus antara {MIN_MIC_GAIN} sampai "
                f"{MAX_MIC_GAIN}."
            )
        return self


class EventPatchPayload(BaseModel):
    level_tertinggi: str
    skor_puncak: StrictInt
    skor_rata_rata: float
    durasi_ramai_detik: float
    durasi_sangat_ramai_detik: float
    alarm_1: StrictInt
    alarm_2: StrictInt
    peak_offset_s: StrictInt
    first_alarm_offset_s: Optional[StrictInt] = None
    rms_dbfs_rata_rata: Optional[float] = None
    rms_dbfs_maksimum: Optional[float] = None
    finished: bool = False

    @model_validator(mode="after")
    def validate_rules(self) -> "EventPatchPayload":
        if self.level_tertinggi not in LEVEL_RANK:
            raise ValueError(
                "Level kejadian harus Menunggu, Peringatan 1, atau Peringatan 2."
            )
        if not 0 <= self.skor_puncak <= 100:
            raise ValueError("Skor puncak harus antara 0 sampai 100.")
        for field_name, field_value in (
            ("skor_rata_rata", self.skor_rata_rata),
            ("durasi_ramai_detik", self.durasi_ramai_detik),
            ("durasi_sangat_ramai_detik", self.durasi_sangat_ramai_detik),
        ):
            _finite(field_value)
            if field_value < 0:
                raise ValueError(f"Nilai {field_name} tidak boleh negatif.")
        if self.skor_rata_rata > 100:
            raise ValueError("Skor rata-rata harus antara 0 sampai 100.")
        if self.alarm_1 < 0 or self.alarm_2 < 0:
            raise ValueError("Jumlah alarm tidak boleh negatif.")
        if self.peak_offset_s < 0:
            raise ValueError("Offset puncak tidak boleh negatif.")
        if self.first_alarm_offset_s is not None and self.first_alarm_offset_s < 0:
            raise ValueError("Offset alarm pertama tidak boleh negatif.")
        for field_name, field_value in (
            ("rms_dbfs_rata_rata", self.rms_dbfs_rata_rata),
            ("rms_dbfs_maksimum", self.rms_dbfs_maksimum),
        ):
            if field_value is None:
                continue
            _finite(field_value)
            if not -120 <= field_value <= 0:
                raise ValueError(f"Nilai {field_name} harus antara -120 sampai 0.")
        return self


def install_exception_handlers(app: Any) -> None:
    """Membuat semua kesalahan validasi request memakai pesan Bahasa Indonesia."""

    @app.exception_handler(RequestValidationError)
    async def _validation_error_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        message = "Data yang dikirim tidak valid."
        for error in exc.errors():
            error_type = str(error.get("type", ""))
            raw_message = str(error.get("msg", ""))
            if error_type == "missing":
                message = "Data yang dikirim tidak lengkap."
                break
            if error_type in ("int_parsing", "int_type"):
                message = "Nilai pengaturan harus berupa angka bulat."
                break
            if error_type in ("float_parsing", "float_type"):
                message = "Nilai pengaturan harus berupa angka."
                break
            if error_type == "value_error":
                message = raw_message.removeprefix("Value error, ")
                break
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content={"detail": message},
        )


def reset_login_attempts() -> None:
    """Membersihkan penghitung rate limit. Dipakai oleh tes."""

    with _login_lock:
        _login_failures.clear()


def reset_event_rate_limits() -> None:
    """Membersihkan rate limit pembuatan kejadian. Dipakai oleh tes."""

    with _event_lock:
        _event_requests.clear()


def _check_event_rate_limit(ip: str) -> None:
    now = time.monotonic()
    with _event_lock:
        attempts = [
            stamp
            for stamp in _event_requests.get(ip, [])
            if now - stamp < EVENT_WINDOW_SECONDS
        ]
        if len(attempts) >= EVENT_MAX_REQUESTS:
            _event_requests[ip] = attempts
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Terlalu banyak permintaan kejadian. Coba lagi sebentar lagi.",
            )
        attempts.append(now)
        _event_requests[ip] = attempts


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


def _active_failures(ip: str, now: float) -> list[float]:
    attempts = _login_failures.get(ip, [])
    return [stamp for stamp in attempts if now - stamp < LOGIN_WINDOW_SECONDS]


def _check_login_rate_limit(ip: str) -> None:
    now = time.monotonic()
    with _login_lock:
        attempts = _active_failures(ip, now)
        if attempts:
            _login_failures[ip] = attempts
        else:
            _login_failures.pop(ip, None)
        if len(attempts) >= LOGIN_MAX_FAILURES:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Terlalu banyak percobaan login. Coba lagi dalam beberapa menit.",
            )


def _record_login_failure(ip: str) -> None:
    now = time.monotonic()
    with _login_lock:
        attempts = _active_failures(ip, now)
        attempts.append(now)
        _login_failures[ip] = attempts


def _clear_login_failures(ip: str) -> None:
    with _login_lock:
        _login_failures.pop(ip, None)


def _is_https(request: Request) -> bool:
    proto = request.headers.get("x-forwarded-proto", "")
    return proto.split(",", 1)[0].strip().lower() == "https"


def require_admin(request: Request) -> dict[str, Any]:
    """Dependency yang memastikan request membawa sesi admin yang valid."""

    token = request.cookies.get(SESSION_COOKIE)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesi admin tidak valid atau sudah berakhir.",
        )

    row = db.get_session_admin(hash_session_token(token))
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Sesi admin tidak valid atau sudah berakhir.",
        )
    return {"id": int(row["id"]), "username": str(row["username"])}


@router.post("/auth/login")
def login(payload: LoginPayload, request: Request, response: Response):
    ip = _client_ip(request)
    _check_login_rate_limit(ip)

    admin = db.get_admin_by_username(payload.username)
    if admin is None or not verify_password(payload.password, str(admin["password_hash"])):
        _record_login_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Username atau password salah.",
        )

    _clear_login_failures(ip)
    db.delete_expired_sessions()

    token = new_session_token()
    now = datetime.now(timezone.utc).replace(microsecond=0)
    expires_at = now + timedelta(hours=SESSION_HOURS)
    db.create_session(
        admin_id=int(admin["id"]),
        token_hash=hash_session_token(token),
        created_at=now.isoformat(),
        expires_at=expires_at.isoformat(),
    )

    response.set_cookie(
        key=SESSION_COOKIE,
        value=token,
        max_age=SESSION_HOURS * 60 * 60,
        httponly=True,
        samesite="lax",
        path="/",
        secure=_is_https(request),
    )
    return {
        "username": str(admin["username"]),
        "expires_at": expires_at.isoformat(),
    }


@router.post("/auth/logout")
def logout(request: Request, response: Response):
    token = request.cookies.get(SESSION_COOKIE)
    if token:
        db.delete_session(hash_session_token(token))
    response.delete_cookie(key=SESSION_COOKIE, path="/")
    return {"ok": True}


@router.get("/auth/me")
def me(admin: dict[str, Any] = Depends(require_admin)):
    return admin


@router.get("/settings")
def read_settings():
    return db.get_settings_payload()


def _validated_settings(payload: SettingsPayload) -> dict[str, int | float]:
    return {
        "threshold1": int(payload.threshold1),
        "threshold2": int(payload.threshold2),
        "calmHoldSeconds": int(payload.calmHoldSeconds),
        "confirmDelaySeconds": int(payload.confirmDelaySeconds),
        "alarmRepeatSeconds": int(payload.alarmRepeatSeconds),
        "micGain": float(payload.micGain),
    }


@router.put("/settings")
def write_settings(
    payload: SettingsPayload,
    _admin: dict[str, Any] = Depends(require_admin),
):
    return db.update_settings(_validated_settings(payload))


@router.post("/settings/reset")
def reset_settings(_admin: dict[str, Any] = Depends(require_admin)):
    return db.reset_settings()


def _event_dict(row: Any) -> dict[str, Any]:
    payload: dict[str, Any] = {
        column: row[column] for column in EVENT_COLUMNS if column != "no"
    }
    payload["id"] = int(row["id"])
    return payload


def _event_payload(row: Any, number: int) -> dict[str, Any]:
    payload: dict[str, Any] = {"no": number}
    payload.update(_event_dict(row))
    return payload


def _validate_event_filters(
    date_from: Optional[str],
    date_to: Optional[str],
    level: Optional[str],
    status_kejadian: Optional[str],
) -> dict[str, Optional[str]]:
    normalized: dict[str, Optional[str]] = {
        "date_from": None,
        "date_to": None,
        "level": None,
        "status": None,
    }

    for raw_value, key, label in (
        (date_from, "date_from", "awal"),
        (date_to, "date_to", "akhir"),
    ):
        if not raw_value:
            continue
        try:
            normalized[key] = date_type.fromisoformat(raw_value).isoformat()
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Format tanggal {label} harus YYYY-MM-DD.",
            )

    if (
        normalized["date_from"]
        and normalized["date_to"]
        and normalized["date_from"] > normalized["date_to"]
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Tanggal awal tidak boleh setelah tanggal akhir.",
        )

    if level:
        if level not in db.EVENT_LEVELS:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Level kejadian tidak valid.",
            )
        normalized["level"] = level

    if status_kejadian:
        if status_kejadian not in db.EVENT_STATUSES:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Status kejadian tidak valid.",
            )
        normalized["status"] = status_kejadian

    return normalized


def _csv_cell(value: Any, decimal_separator: str) -> str:
    if value is None:
        return ""
    if isinstance(value, bool):
        return "Ya" if value else "Tidak"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        text = f"{value:.2f}".rstrip("0").rstrip(".")
        if text in ("", "-0"):
            text = "0"
        return text.replace(".", decimal_separator)
    return str(value)


def _build_csv(rows: list[Any], export_format: str) -> bytes:
    decimal_separator = "," if export_format == "csv_id" else "."
    delimiter = ";" if export_format == "csv_id" else ","
    buffer = io.StringIO()
    writer = csv.writer(buffer, delimiter=delimiter, lineterminator="\r\n")
    writer.writerow(EVENT_COLUMNS)
    for number, row in enumerate(rows, start=1):
        writer.writerow(
            [
                str(number)
                if column == "no"
                else _csv_cell(row[column], decimal_separator)
                for column in EVENT_COLUMNS
            ]
        )
    return ("\ufeff" + buffer.getvalue()).encode("utf-8")


@router.post("/events")
def create_event(payload: EventCreatePayload, request: Request):
    """Membuat kejadian keramaian baru untuk dashboard publik."""

    _check_event_rate_limit(_client_ip(request))
    token = new_event_token()
    event_id, started_at = db.create_crowd_event(
        ambang_1=int(payload.ambang_1),
        ambang_2=int(payload.ambang_2),
        mic_gain=float(payload.mic_gain),
        event_token_hash=hash_event_token(token),
    )
    return {
        "id": event_id,
        "update_token": token,
        "started_at": started_at,
        "jam_mulai": db.format_lab_time(started_at),
        "status_kejadian": "Berlangsung",
    }


@router.patch("/events/{event_id}")
def update_event(
    event_id: int,
    payload: EventPatchPayload,
    x_event_token: Optional[str] = Header(None, alias="X-Event-Token"),
):
    """Memperbarui kejadian memakai token yang diberikan saat pembuatan."""

    if not x_event_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Token kejadian wajib disertakan.",
        )

    db.mark_interrupted_events(only_stale=True)
    row = db.get_crowd_event(event_id)
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kejadian tidak ditemukan.",
        )

    if not hmac.compare_digest(
        hash_event_token(x_event_token), str(row["event_token_hash"])
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token kejadian tidak cocok.",
        )

    if str(row["status_kejadian"]) != "Berlangsung":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Kejadian sudah ditutup dan tidak bisa diperbarui.",
        )

    if LEVEL_RANK[payload.level_tertinggi] < LEVEL_RANK[str(row["level_tertinggi"])]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Level kejadian tidak boleh turun.",
        )

    monotonic_fields = (
        "durasi_ramai_detik",
        "durasi_sangat_ramai_detik",
        "skor_puncak",
        "alarm_1",
        "alarm_2",
    )
    for field_name in monotonic_fields:
        new_value = getattr(payload, field_name)
        stored_value = row[field_name]
        if float(new_value) < float(stored_value):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Nilai {field_name} tidak boleh turun.",
            )

    stored_rms_max = row["rms_dbfs_maksimum"]
    if (
        payload.rms_dbfs_maksimum is not None
        and stored_rms_max is not None
        and payload.rms_dbfs_maksimum < float(stored_rms_max)
    ):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Nilai rms_dbfs_maksimum tidak boleh turun.",
        )

    stored_first = row["detik_ke_alarm_pertama"]
    if stored_first is not None:
        first_alarm: Optional[float] = float(stored_first)
    elif payload.first_alarm_offset_s is not None:
        first_alarm = float(payload.first_alarm_offset_s)
    else:
        first_alarm = None

    stored_rms_avg = row["rms_dbfs_rata_rata"]
    rms_avg = (
        float(payload.rms_dbfs_rata_rata)
        if payload.rms_dbfs_rata_rata is not None
        else stored_rms_avg
    )
    rms_max = (
        float(payload.rms_dbfs_maksimum)
        if payload.rms_dbfs_maksimum is not None
        else stored_rms_max
    )

    started_at = int(row["started_at"])
    now_epoch = int(time.time())
    is_finished = bool(payload.finished)

    values: dict[str, Any] = {
        "last_update_at": now_epoch,
        "level_tertinggi": payload.level_tertinggi,
        "skor_puncak": int(payload.skor_puncak),
        "skor_rata_rata": float(payload.skor_rata_rata),
        "durasi_ramai_detik": float(payload.durasi_ramai_detik),
        "durasi_sangat_ramai_detik": float(payload.durasi_sangat_ramai_detik),
        "alarm_1": int(payload.alarm_1),
        "alarm_2": int(payload.alarm_2),
        "jam_puncak": db.format_lab_time(started_at + int(payload.peak_offset_s)),
        "detik_ke_alarm_pertama": first_alarm,
        "jam_alarm_pertama": (
            db.format_lab_time(started_at + int(first_alarm))
            if first_alarm is not None
            else None
        ),
        "rms_dbfs_rata_rata": rms_avg,
        "rms_dbfs_maksimum": rms_max,
        "updated_at": db.utc_now_iso(),
    }
    if is_finished:
        values["status_kejadian"] = "Selesai"
        values["jam_selesai"] = db.format_lab_time(now_epoch)

    db.update_crowd_event(event_id, values)
    updated = db.get_crowd_event(event_id)
    if updated is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Kejadian tidak ditemukan.",
        )
    return _event_dict(updated)


@router.get("/admin/events")
def list_events(
    date_from: Optional[str] = Query(None, alias="from"),
    date_to: Optional[str] = Query(None, alias="to"),
    level: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    page: int = Query(1, ge=1),
    page_size: int = Query(25, ge=1, le=200),
    _admin: dict[str, Any] = Depends(require_admin),
):
    """Menampilkan riwayat kejadian untuk admin."""

    filters = _validate_event_filters(date_from, date_to, level, status_filter)
    db.mark_interrupted_events(only_stale=True)
    offset = (page - 1) * page_size
    rows, total = db.query_crowd_events(
        date_from=filters["date_from"],
        date_to=filters["date_to"],
        level=filters["level"],
        status_kejadian=filters["status"],
        limit=page_size,
        offset=offset,
        ascending=False,
    )
    items = [_event_payload(row, offset + index + 1) for index, row in enumerate(rows)]
    total_pages = (total + page_size - 1) // page_size
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": total_pages,
    }


@router.get("/admin/events/export")
def export_events(
    date_from: Optional[str] = Query(None, alias="from"),
    date_to: Optional[str] = Query(None, alias="to"),
    level: Optional[str] = None,
    status_filter: Optional[str] = Query(None, alias="status"),
    export_format: str = Query("csv_id", alias="format"),
    _admin: dict[str, Any] = Depends(require_admin),
):
    """Mengunduh riwayat kejadian dalam format CSV."""

    if export_format not in ("csv_id", "csv"):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Format ekspor harus csv_id atau csv.",
        )

    filters = _validate_event_filters(date_from, date_to, level, status_filter)
    db.mark_interrupted_events(only_stale=True)
    rows, _total = db.query_crowd_events(
        date_from=filters["date_from"],
        date_to=filters["date_to"],
        level=filters["level"],
        status_kejadian=filters["status"],
        ascending=True,
    )
    content = _build_csv(rows, export_format)
    filename = (
        "silentguard-keramaian-"
        f"{db.format_lab_datetime_compact(int(time.time()))}.csv"
    )
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
