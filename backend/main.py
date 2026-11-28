"""Server API FastAPI untuk SilentGuard Lab."""

import math
import os
import time
from contextlib import asynccontextmanager
from typing import List
import numpy as np
from fastapi import FastAPI, Header, HTTPException, Request, Response, status
from fastapi.middleware.cors import CORSMiddleware

import admin_routes
import db
import inference

# Konfigurasi CORS dari environment variable
_env_origins = os.environ.get("ALLOWED_ORIGINS", "*")
ALLOWED_ORIGINS: List[str] = [origin.strip() for origin in _env_origins.split(",") if origin.strip()]


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Menyiapkan database, admin awal, lalu memuat model ke memori."""
    db.init_db()
    db.mark_interrupted_events(only_stale=False)
    db.ensure_initial_admin()
    try:
        inference.load_model()
        print("[SilentGuard Lab] Model klasifikasi berhasil dimuat ke memori.")
    except Exception as exc:
        print(f"[SilentGuard Lab] Gagal memuat model saat startup: {exc}")
        raise
    yield


app = FastAPI(
    title="SilentGuard Lab API",
    description="Sistem inferensi deteksi kebisingan audio lab berbasis browser.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(admin_routes.router)
admin_routes.install_exception_handlers(app)


@app.get("/")
def root():
    """Endpoint utama API SilentGuard Lab."""
    return {
        "service": "SilentGuard Lab API",
        "status": "online",
        "port": int(os.environ.get("PORT", 8007)),
        "docs": "/docs",
        "health": "/health",
    }


@app.get("/health")
def health():
    """Endpoint pemeriksaan kesehatan dan kesiapan model."""
    info = inference.get_model_info()
    if not info["model_loaded"]:
        try:
            inference.load_model()
            info = inference.get_model_info()
        except Exception as exc:
            return {
                "status": "error",
                "model_loaded": False,
                "error": str(exc),
                "sklearn_version": info["sklearn_version"],
            }

    return {
        "status": "ok",
        "model_loaded": info["model_loaded"],
        "model_version": info["model_version"],
        "model_artifact": info["model_artifact"],
        "feature_count": info["feature_count"],
        "selected_feature_count": info["selected_feature_count"],
        "selected_features_by_estimator": info["selected_features_by_estimator"],
        "decision_threshold": info["decision_threshold"],
        "sklearn_version": info["sklearn_version"],
        "sample_rate": info["sample_rate"],
        "classes": info["classes"],
    }


def compute_rms_dbfs(samples: np.ndarray) -> float:
    """Menghitung RMS dBFS dari sampel yang sudah dikenai gain mikrofon.

    Nilai gain mikrofon diterapkan di browser sebelum audio dikirim. Rumus ini
    memakai sampel setelah clip agar konsisten dengan input model.
    """

    if samples.size == 0:
        return -120.0
    mean_square = float(np.mean(np.square(samples.astype(np.float64))))
    rms = float(np.sqrt(mean_square))
    return round(20.0 * math.log10(max(rms, 1e-6)), 2)


@app.post("/predict")
async def predict(
    request: Request,
    content_type: str = Header(None, alias="Content-Type"),
    x_audio_format: str = Header("int16le", alias="X-Audio-Format"),
    x_sample_rate: str = Header(None, alias="X-Sample-Rate"),
):
    """Mengklasifikasikan audio PCM mono menjadi probabilitas suara berisik.

    Kontrak API:
    - Header Content-Type: application/octet-stream
    - Header X-Audio-Format: float32le (atau int16le untuk klien lama)
    - Header X-Sample-Rate: 22050
    - Body: Byte stream little-endian sesuai format yang dikirim
    """
    start_time = time.perf_counter()

    # 1. Validasi header Content-Type
    if not content_type or "application/octet-stream" not in content_type:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="Header Content-Type harus berupa application/octet-stream.",
        )

    # 2. Validasi sample rate
    expected_sr = inference.get_model_info()["sample_rate"]
    if not x_sample_rate:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Header X-Sample-Rate wajib disertakan (diharapkan: {expected_sr}).",
        )

    try:
        sr_val = int(x_sample_rate.strip())
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Header X-Sample-Rate harus berupa bilangan bulat (diterima: {x_sample_rate}).",
        )

    if sr_val != expected_sr:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Sample rate {sr_val} tidak sesuai dengan model ({expected_sr} Hz).",
        )

    # 3. Baca body byte stream
    body_bytes = await request.body()
    if not body_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Body audio kosong.",
        )

    audio_format = x_audio_format.strip().lower()
    bytes_per_sample = {"int16le": 2, "float32le": 4}.get(audio_format)
    if bytes_per_sample is None:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail="X-Audio-Format harus int16le atau float32le.",
        )

    if len(body_bytes) % bytes_per_sample != 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Panjang byte stream tidak valid untuk {audio_format}.",
        )

    # Minimal durasi audio 0.5 detik untuk ekstraksi STFT yang stabil
    min_bytes = int(sr_val * 0.5 * bytes_per_sample)
    if len(body_bytes) < min_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Durasi audio terlalu pendek (minimal {min_bytes} byte / 0.5 detik).",
        )

    # 4. Decode PCM ke float32 tanpa membulatkan input Float32 dari browser.
    if audio_format == "float32le":
        float32_samples = np.frombuffer(body_bytes, dtype="<f4").astype(np.float32, copy=False)
        if not np.all(np.isfinite(float32_samples)):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Audio Float32 mengandung nilai NaN atau tak hingga.",
            )
        float32_samples = np.clip(float32_samples, -1.0, 1.0)
    else:
        int16_samples = np.frombuffer(body_bytes, dtype="<i2")
        float32_samples = int16_samples.astype(np.float32) / 32768.0

    # 5. Jalankan inferensi (audio tidak pernah disimpan ke disk atau dicatat ke log)
    rms_dbfs = compute_rms_dbfs(float32_samples)
    try:
        noise_prob, label = inference.predict_noise_probability(float32_samples, sample_rate=sr_val)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Kegagalan inferensi model: {exc}",
        )

    elapsed_ms = int((time.perf_counter() - start_time) * 1000)

    return {
        "noise_probability": round(noise_prob, 4),
        "label": label,
        "processing_ms": elapsed_ms,
        "rms_dbfs": rms_dbfs,
    }
