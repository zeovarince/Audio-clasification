/** Pencatatan kejadian keramaian tanpa ketergantungan pada React. */

import type {
  CreateEventInput,
  CreateEventResponse,
  UpdateEventInput,
} from "./api";
import { EVENT_UPDATE_INTERVAL_MS } from "./config.ts";
import type { AlarmSound, AlarmState } from "./alarm-machine";

export type CrowdLevel = UpdateEventInput["level_tertinggi"];

export interface EventTrackerSettings {
  threshold1: number;
  threshold2: number;
  micGain: number;
}

export interface EventTrackerStep {
  score: number;
  state: AlarmState;
  play: AlarmSound;
  rms_dbfs?: number;
  at: number;
}

export interface EventTrackerTransport {
  create: (input: CreateEventInput) => Promise<CreateEventResponse>;
  update: (
    id: number,
    token: string,
    input: UpdateEventInput
  ) => Promise<void>;
}

interface EventRecord {
  id: number;
  token: string;
}

interface ActiveEvent {
  startedAt: number;
  lastStepAt: number;
  lastPatchAt: number;
  settings: EventTrackerSettings;
  record: EventRecord | null;
  level: CrowdLevel;
  peakScore: number;
  peakOffsetSeconds: number;
  scoreSum: number;
  scoreCount: number;
  rmsSum: number;
  rmsCount: number;
  rmsMaximum: number | null;
  busySeconds: number;
  veryBusySeconds: number;
  alarm1Count: number;
  alarm2Count: number;
  firstAlarmOffsetSeconds: number | null;
  finished: boolean;
  syncPromise: Promise<void> | null;
  syncRequested: boolean;
  forceUpdate: boolean;
}

function levelForState(state: AlarmState): CrowdLevel {
  if (state === "PERINGATAN_2") return "Peringatan 2";
  if (state === "PERINGATAN_1") return "Peringatan 1";
  return "Menunggu";
}

function levelRank(level: CrowdLevel): number {
  if (level === "Peringatan 2") return 2;
  if (level === "Peringatan 1") return 1;
  return 0;
}

function validRms(value: number | undefined): number | null {
  if (value === undefined || !Number.isFinite(value)) return null;
  return Math.max(-120, Math.min(0, value));
}

function roundTwo(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Membuat pelacak kejadian yang mengisolasi kegagalan jaringan dari alarm. */
export function createEventTracker(transport: EventTrackerTransport) {
  let previousState: AlarmState = "AMAN";
  let activeEvent: ActiveEvent | null = null;
  const pendingSyncs = new Set<Promise<void>>();

  function snapshot(event: ActiveEvent): UpdateEventInput {
    return {
      level_tertinggi: event.level,
      skor_puncak: Math.max(0, Math.min(100, Math.round(event.peakScore))),
      skor_rata_rata: roundTwo(event.scoreSum / Math.max(1, event.scoreCount)),
      durasi_ramai_detik: roundTwo(event.busySeconds),
      durasi_sangat_ramai_detik: roundTwo(event.veryBusySeconds),
      alarm_1: event.alarm1Count,
      alarm_2: event.alarm2Count,
      peak_offset_s: event.peakOffsetSeconds,
      first_alarm_offset_s: event.firstAlarmOffsetSeconds,
      rms_dbfs_rata_rata:
        event.rmsCount > 0 ? roundTwo(event.rmsSum / event.rmsCount) : null,
      rms_dbfs_maksimum: event.rmsMaximum,
      finished: event.finished,
    };
  }

  function synchronize(event: ActiveEvent, force: boolean): Promise<void> {
    if (force) event.forceUpdate = true;
    if (event.syncPromise) {
      event.syncRequested = true;
      return event.syncPromise;
    }

    const task = (async () => {
      try {
        do {
          event.syncRequested = false;
          const shouldUpdate =
            event.forceUpdate ||
            event.finished ||
            event.lastStepAt - event.lastPatchAt >= EVENT_UPDATE_INTERVAL_MS;
          event.forceUpdate = false;

          if (!event.record) {
            const created = await transport.create({
              ambang_1: event.settings.threshold1,
              ambang_2: event.settings.threshold2,
              mic_gain: event.settings.micGain,
            });
            event.record = { id: created.id, token: created.update_token };
          }

          if (shouldUpdate && event.record) {
            await transport.update(
              event.record.id,
              event.record.token,
              snapshot(event)
            );
            event.lastPatchAt = event.lastStepAt;
          }
        } while (event.syncRequested);
      } catch (error) {
        // Logging hanya memuat error request. Data audio tidak pernah dikirim ke log.
        console.warn("Pembaruan kejadian keramaian gagal.", error);
      } finally {
        event.syncPromise = null;
      }
    })();

    event.syncPromise = task;
    pendingSyncs.add(task);
    void task.then(() => pendingSyncs.delete(task));
    return task;
  }

  function startEvent(at: number, settings: EventTrackerSettings): ActiveEvent {
    return {
      startedAt: at,
      lastStepAt: at,
      lastPatchAt: at,
      settings: { ...settings },
      record: null,
      level: "Menunggu",
      peakScore: Number.NEGATIVE_INFINITY,
      peakOffsetSeconds: 0,
      scoreSum: 0,
      scoreCount: 0,
      rmsSum: 0,
      rmsCount: 0,
      rmsMaximum: null,
      busySeconds: 0,
      veryBusySeconds: 0,
      alarm1Count: 0,
      alarm2Count: 0,
      firstAlarmOffsetSeconds: null,
      finished: false,
      syncPromise: null,
      syncRequested: false,
      forceUpdate: false,
    };
  }

  function recordStep(event: ActiveEvent, input: EventTrackerStep): void {
    const elapsedSeconds = Math.max(
      0,
      Math.min(3, (input.at - event.lastStepAt) / 1000)
    );
    if (input.score >= event.settings.threshold1) {
      event.busySeconds += elapsedSeconds;
    }
    if (input.score >= event.settings.threshold2) {
      event.veryBusySeconds += elapsedSeconds;
    }

    event.scoreSum += input.score;
    event.scoreCount += 1;
    const offsetSeconds = Math.max(
      0,
      Math.floor((input.at - event.startedAt) / 1000)
    );
    if (input.score > event.peakScore) {
      event.peakScore = input.score;
      event.peakOffsetSeconds = offsetSeconds;
    }

    const rms = validRms(input.rms_dbfs);
    if (rms !== null) {
      event.rmsSum += rms;
      event.rmsCount += 1;
      event.rmsMaximum =
        event.rmsMaximum === null ? rms : Math.max(event.rmsMaximum, rms);
    }

    const currentLevel = levelForState(input.state);
    if (levelRank(currentLevel) > levelRank(event.level)) {
      event.level = currentLevel;
    }
    if (input.play === "alarm1") event.alarm1Count += 1;
    if (input.play === "alarm2") event.alarm2Count += 1;
    if (
      input.play !== null &&
      event.firstAlarmOffsetSeconds === null
    ) {
      event.firstAlarmOffsetSeconds = offsetSeconds;
    }

    event.lastStepAt = input.at;
  }

  function step(input: EventTrackerStep, settings: EventTrackerSettings): void {
    const at = Number.isFinite(input.at) ? input.at : Date.now();
    const normalizedInput = { ...input, at };
    if (
      activeEvent === null &&
      previousState === "AMAN" &&
      input.state !== "AMAN"
    ) {
      activeEvent = startEvent(at, settings);
      void synchronize(activeEvent, false);
    }

    const event = activeEvent;
    if (event) {
      recordStep(event, normalizedInput);
      if (input.state === "AMAN") {
        event.finished = true;
        activeEvent = null;
        void synchronize(event, true);
      } else if (
        event.record === null ||
        at - event.lastPatchAt >= EVENT_UPDATE_INTERVAL_MS
      ) {
        void synchronize(event, false);
      }
    }

    previousState = input.state;
  }

  function close(): void {
    if (activeEvent) {
      const event = activeEvent;
      event.finished = true;
      activeEvent = null;
      void synchronize(event, true);
    }
    previousState = "AMAN";
  }

  async function flush(): Promise<void> {
    while (pendingSyncs.size > 0) {
      await Promise.all(Array.from(pendingSyncs));
    }
  }

  return { step, close, flush };
}
