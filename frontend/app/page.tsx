"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import Waveform from "@/components/Waveform";
import AcousticSpectrum from "@/components/AcousticSpectrum";
import NoiseMeter from "@/components/NoiseMeter";
import StatusCard from "@/components/StatusCard";
import AlarmHistory, { type AlarmHistoryEntry } from "@/components/AlarmHistory";
import StatusPill from "@/components/StatusPill";
import SettingsDrawer from "@/components/SettingsDrawer";
import SplashScreen from "@/components/SplashScreen";
import ShapeGrid from "@/components/ShapeGrid";
import { createAudioCapture, type AudioCapture } from "@/lib/audio-capture";
import {
  createAlarmMachine,
  type AlarmState,
} from "@/lib/alarm-machine";
import { createSmoother } from "@/lib/smoothing";
import { createAlarmPlayer } from "@/lib/alarm-player";
import {
  ApiError,
  createEvent,
  getSettings,
  updateEvent,
  type GlobalSettings,
} from "@/lib/api";
import { createEventTracker } from "@/lib/event-tracker";
import {
  DEFAULT_THRESHOLD_1,
  DEFAULT_THRESHOLD_2,
  DEFAULT_CALM_HOLD_SECONDS,
  DEFAULT_CONFIRM_DELAY_SECONDS,
  DEFAULT_ALARM_REPEAT_SECONDS,
  DEFAULT_MIC_GAIN,
  JUMP_TO_ALARM_2,
  SMOOTHING_WINDOW,
  SETTINGS_POLL_INTERVAL_MS,
} from "@/lib/config";

type DashboardSettings = Omit<GlobalSettings, "updated_at">;

const DEFAULT_SETTINGS: DashboardSettings = {
  threshold1: DEFAULT_THRESHOLD_1,
  threshold2: DEFAULT_THRESHOLD_2,
  calmHoldSeconds: DEFAULT_CALM_HOLD_SECONDS,
  confirmDelaySeconds: DEFAULT_CONFIRM_DELAY_SECONDS,
  alarmRepeatSeconds: DEFAULT_ALARM_REPEAT_SECONDS,
  micGain: DEFAULT_MIC_GAIN,
};

function toDashboardSettings(settings: GlobalSettings): DashboardSettings {
  return {
    threshold1: settings.threshold1,
    threshold2: settings.threshold2,
    calmHoldSeconds: settings.calmHoldSeconds,
    confirmDelaySeconds: settings.confirmDelaySeconds,
    alarmRepeatSeconds: settings.alarmRepeatSeconds,
    micGain: settings.micGain,
  };
}

function sameSettings(
  first: DashboardSettings,
  second: DashboardSettings
): boolean {
  return (
    first.threshold1 === second.threshold1 &&
    first.threshold2 === second.threshold2 &&
    first.calmHoldSeconds === second.calmHoldSeconds &&
    first.confirmDelaySeconds === second.confirmDelaySeconds &&
    first.alarmRepeatSeconds === second.alarmRepeatSeconds &&
    first.micGain === second.micGain
  );
}

function makeAlarmMachine(settings: DashboardSettings) {
  return createAlarmMachine({
    threshold1: settings.threshold1,
    threshold2: settings.threshold2,
    calmHoldMs: settings.calmHoldSeconds * 1000,
    jumpToAlarm2: JUMP_TO_ALARM_2,
    confirmDelayMs: settings.confirmDelaySeconds * 1000,
    repeatIntervalMs: settings.alarmRepeatSeconds * 1000,
  });
}

async function getSettingsWithTimeout(): Promise<GlobalSettings> {
  const controller = new AbortController();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timeoutId = setTimeout(() => {
      controller.abort();
      reject(new Error("Pengaturan server tidak merespons dalam 3 detik."));
    }, 3000);
  });

  try {
    return await Promise.race([getSettings(controller.signal), timeout]);
  } finally {
    if (timeoutId !== undefined) clearTimeout(timeoutId);
  }
}

export default function Home() {
  // State aplikasi
  const [isActive, setIsActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSplash, setShowSplash] = useState(true);
  const [alarmState, setAlarmState] = useState<AlarmState>("AMAN");
  const [score, setScore] = useState<number>(0);
  const [modelNoisyDetected, setModelNoisyDetected] = useState(false);
  const [calmRemaining, setCalmRemaining] = useState<number | undefined>(
    undefined
  );
  const [confirmRemaining, setConfirmRemaining] = useState<number | undefined>(
    undefined
  );
  const [repeatRemaining, setRepeatRemaining] = useState<number | undefined>(
    undefined
  );
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  const [alarmHistory, setAlarmHistory] = useState<AlarmHistoryEntry[]>([]);
  const [isTabHidden, setIsTabHidden] = useState(false);
  const [isTestingAlarm, setIsTestingAlarm] = useState(false);

  // State pengaturan
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [threshold1, setThreshold1] = useState(DEFAULT_THRESHOLD_1);
  const [threshold2, setThreshold2] = useState(DEFAULT_THRESHOLD_2);
  const [calmHoldSeconds, setCalmHoldSeconds] = useState(
    DEFAULT_CALM_HOLD_SECONDS
  );
  const [confirmDelaySeconds, setConfirmDelaySeconds] = useState(
    DEFAULT_CONFIRM_DELAY_SECONDS
  );
  const [alarmRepeatSeconds, setAlarmRepeatSeconds] = useState(
    DEFAULT_ALARM_REPEAT_SECONDS
  );
  const [micGain, setMicGain] = useState(DEFAULT_MIC_GAIN);

  // Referensi modul audio & logika
  const audioCaptureRef = useRef<AudioCapture | null>(null);
  const alarmMachineRef = useRef<ReturnType<typeof createAlarmMachine> | null>(
    null
  );
  const smootherRef = useRef<ReturnType<typeof createSmoother> | null>(null);
  const alarmPlayerRef = useRef<ReturnType<typeof createAlarmPlayer> | null>(
    null
  );
  const eventTrackerRef = useRef<ReturnType<typeof createEventTracker> | null>(
    null
  );
  const currentSettingsRef = useRef<DashboardSettings>(DEFAULT_SETTINGS);
  const initialSettingsPromiseRef = useRef<Promise<void> | null>(null);
  const lifecycleVersionRef = useRef(0);

  if (eventTrackerRef.current === null) {
    eventTrackerRef.current = createEventTracker({
      create: createEvent,
      update: updateEvent,
    });
  }

  const applySettings = useCallback((serverSettings: GlobalSettings) => {
    const nextSettings = toDashboardSettings(serverSettings);
    if (
      !Object.values(nextSettings).every(Number.isFinite) ||
      nextSettings.threshold1 < 10 ||
      nextSettings.threshold2 > 100 ||
      nextSettings.threshold2 <= nextSettings.threshold1
    ) {
      throw new Error("Pengaturan server tidak valid.");
    }
    if (sameSettings(currentSettingsRef.current, nextSettings)) return;

    if (alarmMachineRef.current) {
      eventTrackerRef.current?.close();
      alarmMachineRef.current = makeAlarmMachine(nextSettings);
    }
    currentSettingsRef.current = nextSettings;
    setThreshold1(nextSettings.threshold1);
    setThreshold2(nextSettings.threshold2);
    setCalmHoldSeconds(nextSettings.calmHoldSeconds);
    setConfirmDelaySeconds(nextSettings.confirmDelaySeconds);
    setAlarmRepeatSeconds(nextSettings.alarmRepeatSeconds);
    setMicGain(nextSettings.micGain);
  }, []);

  // Sinkronkan penguatan mikrofon saat pengaturan server berubah.
  useEffect(() => {
    audioCaptureRef.current?.setGain(micGain);
  }, [micGain]);

  // Ambil pengaturan sebelum alarm machine pertama dibuat, lalu cek berkala.
  useEffect(() => {
    const lifecycleVersion = ++lifecycleVersionRef.current;
    let disposed = false;
    let requestInFlight = false;
    let finishInitialLoad: () => void = () => undefined;
    const initialLoad = new Promise<void>((resolve) => {
      finishInitialLoad = resolve;
    });
    initialSettingsPromiseRef.current = initialLoad;

    const refreshSettings = async (): Promise<void> => {
      if (disposed || requestInFlight) return;
      requestInFlight = true;
      try {
        const serverSettings = await getSettingsWithTimeout();
        if (!disposed) applySettings(serverSettings);
      } catch (settingsError) {
        if (!disposed) {
          console.warn("Pengaturan server tidak tersedia. Memakai nilai cadangan.", settingsError);
        }
      } finally {
        requestInFlight = false;
        finishInitialLoad();
      }
    };

    void refreshSettings();
    const intervalId = setInterval(
      () => void refreshSettings(),
      SETTINGS_POLL_INTERVAL_MS
    );

    return () => {
      disposed = true;
      clearInterval(intervalId);
      if (lifecycleVersionRef.current === lifecycleVersion) {
        lifecycleVersionRef.current += 1;
      }
      finishInitialLoad();
      eventTrackerRef.current?.close();
      audioCaptureRef.current?.stop();
      audioCaptureRef.current = null;
    };
  }, [applySettings]);

  // Monitor tab visibility
  useEffect(() => {
    const handleVisibilityChange = () => {
      setIsTabHidden(document.hidden);
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  // Mulai pemantauan audio otomatis
  const handleStart = useCallback(async () => {
    if (audioCaptureRef.current?.isActive()) return;
    const lifecycleVersion = lifecycleVersionRef.current;

    setError(null);
    setModelNoisyDetected(false);
    let capture: AudioCapture | null = null;

    try {
      await initialSettingsPromiseRef.current;
      if (lifecycleVersion !== lifecycleVersionRef.current) return;
      if (audioCaptureRef.current?.isActive()) return;

      const activeSettings = currentSettingsRef.current;
      if (!alarmPlayerRef.current) {
        alarmPlayerRef.current = createAlarmPlayer();
        alarmPlayerRef.current.init();
      }

      alarmMachineRef.current = makeAlarmMachine(activeSettings);

      smootherRef.current = createSmoother(SMOOTHING_WINDOW);

      capture = createAudioCapture({
        onAnalyser: (node) => {
          setAnalyser(node);
        },
        onPrediction: (result) => {
          if (!smootherRef.current || !alarmMachineRef.current) return;
          setError(null);

          const newScore = smootherRef.current.push(result.noise_probability);
          setModelNoisyDetected(result.label === "berisik");
          const predictionAt = Date.now();
          const step = alarmMachineRef.current.step(newScore, predictionAt);
          const settingsAtPrediction = currentSettingsRef.current;
          eventTrackerRef.current?.step(
            {
              score: newScore,
              state: step.state,
              play: step.play,
              rms_dbfs: result.rms_dbfs,
              at: predictionAt,
            },
            settingsAtPrediction
          );

          setScore(newScore);
          setAlarmState(step.state);
          setCalmRemaining(step.calmRemainingSeconds);
          setConfirmRemaining(step.confirmRemainingSeconds);
          setRepeatRemaining(step.repeatRemainingSeconds);

          const playedAlarm = step.play;
          if (playedAlarm && alarmPlayerRef.current) {
            alarmPlayerRef.current.play(playedAlarm);
            const now = new Date();
            const timeStr = now.toTimeString().slice(0, 8);
            setAlarmHistory((prev) => [
              {
                time: timeStr,
                type: playedAlarm,
                threshold:
                  playedAlarm === "alarm1"
                    ? settingsAtPrediction.threshold1
                    : settingsAtPrediction.threshold2,
                score: newScore,
              },
              ...prev.slice(0, 19),
            ]);
          }
        },
        onError: (err) => {
          if (lifecycleVersion !== lifecycleVersionRef.current) return;
          console.error("Audio capture/predict error:", err);
          if (err instanceof ApiError && err.kind === "network") {
            setError(
              "Server klasifikasi belum terjangkau. Jalankan backend FastAPI, lalu coba lagi."
            );
            return;
          }
          if (err instanceof ApiError && err.kind === "timeout") {
            setError(
              "Server klasifikasi terlalu lama merespons. Memeriksa koneksi lagi..."
            );
            return;
          }
          setError("Server klasifikasi belum merespons. Memeriksa koneksi lagi...");
        },
      }, activeSettings.micGain);

      audioCaptureRef.current = capture;
      await capture.start();
      if (lifecycleVersion !== lifecycleVersionRef.current) {
        capture.stop();
        if (audioCaptureRef.current === capture) audioCaptureRef.current = null;
        return;
      }
      setIsActive(true);
    } catch (err: unknown) {
      if (capture) {
        capture.stop();
        if (audioCaptureRef.current === capture) audioCaptureRef.current = null;
      }
      if (lifecycleVersion !== lifecycleVersionRef.current) return;
      console.warn("Mencoba memulai mikrofon otomatis:", err);
      const errObj = err as { name?: string; message?: string };
      if (
        errObj?.name === "NotAllowedError" ||
        errObj?.name === "PermissionDeniedError" ||
        errObj?.message?.includes?.("Permission denied")
      ) {
        setError(
          "Izin mikrofon belum diberikan. Izinkan akses mikrofon di browser untuk pemantauan otomatis."
        );
      } else {
        setError(
          err instanceof Error
            ? err.message
            : "Memerlukan izin mikrofon browser untuk mengaktifkan pemantauan."
        );
      }
    }
  }, []);

  // Otomatis aktif saat halaman dimuat
  useEffect(() => {
    let unmounted = false;

    // Mulai otomatis langsung
    handleStart();

    // Fallback autoplay browser: interaksi pertama (klik/sentuh di mana saja) langsung menyambung audio
    const handleFirstInteraction = () => {
      if (!unmounted && !audioCaptureRef.current?.isActive()) {
        handleStart();
      }
    };

    window.addEventListener("click", handleFirstInteraction, { once: true });
    window.addEventListener("keydown", handleFirstInteraction, { once: true });
    window.addEventListener("touchstart", handleFirstInteraction, { once: true });

    return () => {
      unmounted = true;
      window.removeEventListener("click", handleFirstInteraction);
      window.removeEventListener("keydown", handleFirstInteraction);
      window.removeEventListener("touchstart", handleFirstInteraction);
    };
  }, [handleStart]);

  // Tes alarm
  const handleTestAlarms = useCallback(async () => {
    if (isTestingAlarm) return;
    setIsTestingAlarm(true);
    try {
      if (!alarmPlayerRef.current) {
        alarmPlayerRef.current = createAlarmPlayer();
        alarmPlayerRef.current.init();
      }
      await alarmPlayerRef.current.testAlarms();
    } catch (err) {
      console.error("Tes alarm gagal:", err);
    } finally {
      setIsTestingAlarm(false);
    }
  }, [isTestingAlarm]);

  return (
    <>
      {/* GSAP SPLASH SCREEN INTERAKTIF (Hanya tampil satu kali) */}
      {showSplash && (
        <SplashScreen
          onFinish={() => {
            setShowSplash(false);
            handleStart();
          }}
        />
      )}

      {/* REACT BITS SHAPEGRID INTERACTIVE BACKGROUND */}
      <div
        style={{
          position: "fixed",
          inset: 0,
          zIndex: 0,
          pointerEvents: "none",
          overflow: "hidden",
        }}
        aria-hidden="true"
      >
        <ShapeGrid
          shape="square"
          direction="diagonal"
          lineColor="rgba(186, 215, 247, 0.07)"
          hoverColor="#98c0ef"
          hoverFillColor="#98c0ef"
          fillOpacity={0.14}
          cellSize={44}
          speed={0.35}
          glow={0.45}
          trail={0.7}
          twinkle={0.18}
          clickCascade={true}
          fade={0.88}
          backgroundColor="#05060f"
        />
      </div>

      <div
        style={{
          position: "relative",
          zIndex: 1,
          minHeight: "100vh",
          display: "flex",
          flexDirection: "column",
          padding: "24px 24px 48px",
          maxWidth: "var(--page-max-width)",
          margin: "0 auto",
        }}
      >
        {/* 1. HEADER */}
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "16px",
            marginBottom: "28px",
            paddingBottom: "18px",
            borderBottom: "1px solid var(--color-glass-edge)",
          }}
        >
          {/* Logo & Judul */}
          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                position: "relative",
                width: "48px",
                height: "48px",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  inset: "4px",
                  borderRadius: "50%",
                  background:
                    "radial-gradient(circle, rgba(152, 192, 239, 0.4) 0%, rgba(152, 192, 239, 0.2) 60%, transparent 80%)",
                  filter: "blur(8px)",
                  zIndex: 0,
                }}
              />
              <img
                src="/logosilent.png"
                alt="SilentGuard Lab Logo"
                width={48}
                height={48}
                style={{
                  position: "relative",
                  zIndex: 1,
                  width: "100%",
                  height: "100%",
                  objectFit: "contain",
                  filter: "drop-shadow(0 2px 10px rgba(186, 215, 247, 0.35))",
                }}
              />
            </div>

            <div style={{ display: "flex", flexDirection: "column" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <h1
                  className="gradient-ice-text"
                  style={{
                    fontFamily: "var(--font-aeonikpro)",
                    fontSize: "26px",
                    fontWeight: 500,
                    letterSpacing: "-0.015em",
                    margin: 0,
                    lineHeight: 1.15,
                  }}
                >
                  SilentGuard Lab
                </h1>
                <span
                  className="badge"
                  style={{
                    fontFamily: "var(--font-dotdigital)",
                    fontSize: "11px",
                    letterSpacing: "0.08em",
                    padding: "2px 8px",
                    background: "var(--color-luminous-fill)",
                    color: "var(--color-blueprint-blue)",
                    border: "1px solid var(--color-glass-edge)",
                  }}
                >
                  LIVE
                </span>
              </div>
              <span
                style={{
                  fontSize: "13px",
                  color: "var(--color-fog-veil)",
                  fontFamily: "var(--font-untitled-sans)",
                  marginTop: "2px",
                }}
              >
                Sistem Pemantau Kebisingan Laboratorium Real-time
              </span>
            </div>
          </div>

          {/* Status Pill & Pengaturan */}
          <div style={{ display: "flex", alignItems: "center", gap: "12px", flexWrap: "wrap" }}>
            <StatusPill alarmState={alarmState} isActive={isActive} isModelDetectingNoise={modelNoisyDetected} threshold1={threshold1} threshold2={threshold2} />

            <Link className="btn-ghost model-nav-link" href="/model">
              Tentang Model
            </Link>

            <button
              className="btn-ghost"
              onClick={() => setSettingsOpen(true)}
              id="btn-settings"
              title="Buka pengaturan ambang"
              style={{ padding: "8px 14px" }}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
              <span>Atur</span>
            </button>
          </div>
        </header>

        {/* 2. BANNER TAB DISEMBUNYIKAN (SVG ICON) */}
        {isTabHidden && isActive && (
          <div
            className="badge"
            style={{
              background: "rgba(228, 109, 76, 0.15)",
              color: "var(--color-status-alert)",
              border: "1px solid rgba(228, 109, 76, 0.3)",
              padding: "12px 16px",
              marginBottom: "20px",
              fontSize: "14px",
              borderRadius: "var(--radius-badges)",
              display: "flex",
              alignItems: "center",
              gap: "10px",
            }}
            role="alert"
          >
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ flexShrink: 0 }}
            >
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
              <line x1="12" y1="9" x2="12" y2="13" />
              <line x1="12" y1="17" x2="12.01" y2="17" />
            </svg>
            <span>
              Biarkan tab ini tetap terbuka agar pemantauan kebisingan berjalan normal.
            </span>
          </div>
        )}

        {/* 3. BANNER ERROR */}
        {error && (
          <div
            className="error-banner"
            style={{ marginBottom: "24px" }}
            role="alert"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              style={{ color: "var(--color-status-alert)", flexShrink: 0 }}
            >
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="8" x2="12" y2="12" />
              <line x1="12" y1="16" x2="12.01" y2="16" />
            </svg>
            <div style={{ flex: 1 }}>{error}</div>
            <button
              className="btn-ghost"
              style={{ padding: "4px 12px", fontSize: "12px" }}
              onClick={() => {
                setError(null);
                handleStart();
              }}
            >
              Hubungkan ulang
            </button>
          </div>
        )}

        {/* 4. MAIN CONTENT */}
        <main style={{ display: "flex", flexDirection: "column", gap: "24px" }}>
          {/* WAVEFORM */}
          <section className="visualization-grid" aria-label="Visualisasi audio">
            <div aria-label="Gelombang suara">
              <Waveform
                analyser={analyser}
                isActive={isActive}
                alarmState={alarmState}
                displayGain={micGain}
              />
            </div>
            <AcousticSpectrum analyser={analyser} isActive={isActive} />
          </section>

          {/* METER & KARTU STATUS (GRID RESPONSIF) */}
          <section
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "24px",
            }}
          >
            <NoiseMeter
              score={score}
              threshold1={threshold1}
              threshold2={threshold2}
              alarmState={alarmState}
              isModelDetectingNoise={modelNoisyDetected}
            />
            <StatusCard
              alarmState={alarmState}
              isActive={isActive}
              calmRemainingSeconds={calmRemaining}
              confirmRemainingSeconds={confirmRemaining}
              repeatRemainingSeconds={repeatRemaining}
              threshold1={threshold1}
              threshold2={threshold2}
              isModelDetectingNoise={modelNoisyDetected}
            />
          </section>

          {/* LOG RIWAYAT ALARM & TEST TOOLBAR */}
          <section
            style={{
              display: "flex",
              flexDirection: "column",
              gap: "16px",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                padding: "0 4px",
              }}
            >
              <div
                style={{
                  fontFamily: "var(--font-dotdigital)",
                  fontSize: "13px",
                  letterSpacing: "0.10em",
                  textTransform: "uppercase",
                  color: "var(--color-moon-mist)",
                }}
              >
                LOG PERINGATAN KEBISINGAN
              </div>

              <button
                className="btn-ghost"
                onClick={handleTestAlarms}
                disabled={isTestingAlarm}
                id="btn-test-alarm"
                title="Putar alarm tingkat 1 dan 2 untuk menguji suara"
                style={{ padding: "6px 14px", fontSize: "13px" }}
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                  <path d="M19.07 4.93a10 10 0 0 1 0 14.14M15.54 8.46a5 5 0 0 1 0 7.07" />
                </svg>
                <span>{isTestingAlarm ? "Memutar tes suara..." : "Tes Audio Alarm"}</span>
              </button>
            </div>

            <AlarmHistory entries={alarmHistory} />
          </section>
        </main>

        {/* 5. FOOTER RESMI UNIVERSITAS TRUNOJOYO MADURA */}
        <footer
          style={{
            marginTop: "auto",
            paddingTop: "40px",
            display: "flex",
            flexDirection: "column",
            gap: "24px",
            borderTop: "1px solid var(--color-glass-edge)",
          }}
        >
          {/* Baris Atas: Hak Cipta & Info Kampus */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-start",
              flexWrap: "wrap",
              gap: "20px",
            }}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                <img
                  src="/logo-utm.png"
                  alt="SilentGuard Lab"
                  width={22}
                  height={22}
                  style={{ opacity: 0.85 }}
                />
                <span
                  style={{
                    fontFamily: "var(--font-aeonikpro)",
                    fontSize: "15px",
                    fontWeight: 500,
                    color: "var(--color-frost-glow)",
                  }}
                >
                  Universitas Trunojoyo Madura
                </span>
              </div>
              <div style={{ fontSize: "13px", color: "var(--color-fog-veil)" }}>
                Proyek Sains Data A &bull; Hak Cipta &copy; 2026 SilentGuard Lab
              </div>
            </div>

            {/* Tim Pengembang */}
            <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
              <div
                style={{
                  fontFamily: "var(--font-dotdigital)",
                  fontSize: "11px",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                  color: "var(--color-blueprint-blue)",
                }}
              >
                TIM PENGEMBANG
              </div>
              <ul
                style={{
                  listStyle: "none",
                  margin: 0,
                  padding: 0,
                  fontSize: "13px",
                  color: "var(--color-moon-mist)",
                  display: "flex",
                  flexDirection: "column",
                  gap: "3px",
                }}
              >
                <li>&bull; A. Choiril Anwar EL-Asfihani Risydan</li>
                <li>&bull; M. Hendrik Purwanto</li>
                <li>&bull; Rifqi Fairurrafi</li>
              </ul>
            </div>
          </div>

          {/* Baris Bawah: Telemetri Sistem */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              flexWrap: "wrap",
              gap: "12px",
              fontFamily: "var(--font-dotdigital)",
              fontSize: "11px",
              letterSpacing: "0.06em",
              color: "var(--color-fog-veil)",
              paddingTop: "12px",
              borderTop: "1px dashed rgba(186, 215, 247, 0.08)",
            }}
          >
            <span>MODEL 3.0 | HOLDOUT: 97.50% | 5-FOLD CV: 95.00% (SVM + LIGHTGBM + ET)</span>
            <span>SAMPLE RATE: 22.05 kHz &bull; WINDOW: 5.0S &bull; HOP: 1.0S</span>
          </div>
        </footer>

        {/* 6. DRAWER PENGATURAN */}
        <SettingsDrawer
          isOpen={settingsOpen}
          onClose={() => setSettingsOpen(false)}
          threshold1={threshold1}
          threshold2={threshold2}
          calmHoldSeconds={calmHoldSeconds}
          confirmDelaySeconds={confirmDelaySeconds}
          alarmRepeatSeconds={alarmRepeatSeconds}
          micGain={micGain}
        />
      </div>
    </>
  );
}
