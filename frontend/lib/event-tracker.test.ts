import test from "node:test";
import assert from "node:assert/strict";
import {
  createEventTracker,
  type EventTrackerStep,
  type EventTrackerTransport,
} from "./event-tracker.ts";
import type { CreateEventInput, UpdateEventInput } from "./api.ts";

const settings = { threshold1: 60, threshold2: 75, micGain: 2.5 };

function makeTransport(overrides: Partial<EventTrackerTransport> = {}) {
  const creates: CreateEventInput[] = [];
  const updates: UpdateEventInput[] = [];
  let nextId = 1;
  const transport: EventTrackerTransport = {
    create: async (input) => {
      creates.push(input);
      return {
        id: nextId++,
        update_token: `token-${nextId}`,
        status_kejadian: "Berlangsung",
        jam_mulai: "10:00:00",
      };
    },
    update: async (_id, _token, input) => {
      updates.push(input);
    },
    ...overrides,
  };
  return { transport, creates, updates };
}

function step(overrides: Partial<EventTrackerStep>): EventTrackerStep {
  return {
    score: 65,
    state: "MENUNGGU_1",
    play: null,
    rms_dbfs: -30,
    at: 0,
    ...overrides,
  };
}

test("Kejadian yang batal sebelum alarm disimpan sebagai Menunggu", async () => {
  const { transport, creates, updates } = makeTransport();
  const tracker = createEventTracker(transport);

  tracker.step(step({ at: 1000 }), settings);
  tracker.step(step({ score: 40, state: "AMAN", at: 2000 }), settings);
  await tracker.flush();

  assert.equal(creates.length, 1);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].level_tertinggi, "Menunggu");
  assert.equal(updates[0].alarm_1, 0);
  assert.equal(updates[0].alarm_2, 0);
  assert.equal(updates[0].finished, true);
});

test("Kejadian Peringatan 1 mencatat alarm pertama dan waktu relatif", async () => {
  const { transport, updates } = makeTransport();
  const tracker = createEventTracker(transport);

  tracker.step(step({ at: 1000 }), settings);
  tracker.step(
    step({ state: "PERINGATAN_1", play: "alarm1", score: 70, at: 2000 }),
    settings
  );
  tracker.step(step({ score: 35, state: "AMAN", at: 3000 }), settings);
  await tracker.flush();

  assert.equal(updates.length, 1);
  assert.equal(updates[0].level_tertinggi, "Peringatan 1");
  assert.equal(updates[0].alarm_1, 1);
  assert.equal(updates[0].first_alarm_offset_s, 1);
  assert.equal(updates[0].skor_puncak, 70);
});

test("Peringatan 2 menghitung alarm berulang dan RMS maksimum", async () => {
  const { transport, updates } = makeTransport();
  const tracker = createEventTracker(transport);

  tracker.step(step({ state: "MENUNGGU_2", score: 80, at: 0 }), settings);
  tracker.step(
    step({ state: "PERINGATAN_2", score: 85, play: "alarm2", at: 3000, rms_dbfs: -18 }),
    settings
  );
  tracker.step(
    step({ state: "PERINGATAN_2", score: 90, play: "alarm2", at: 13000, rms_dbfs: -12 }),
    settings
  );
  tracker.step(step({ state: "AMAN", score: 20, at: 14000 }), settings);
  await tracker.flush();

  assert.equal(updates[0].level_tertinggi, "Peringatan 2");
  assert.equal(updates[0].alarm_2, 2);
  assert.equal(updates[0].skor_puncak, 90);
  assert.equal(updates[0].rms_dbfs_maksimum, -12);
});

test("Durasi memakai selisih antar prediksi dan membatasi jeda tiga detik", async () => {
  const { transport, updates } = makeTransport();
  const tracker = createEventTracker(transport);

  tracker.step(step({ at: 0, score: 65 }), settings);
  tracker.step(step({ at: 2000, score: 65 }), settings);
  tracker.step(step({ at: 7000, score: 80, state: "MENUNGGU_2" }), settings);
  tracker.step(step({ at: 9000, score: 20, state: "AMAN" }), settings);
  await tracker.flush();

  assert.equal(updates[0].durasi_ramai_detik, 5);
  assert.equal(updates[0].durasi_sangat_ramai_detik, 3);
});

test("Menutup pelacak saat pengaturan berubah menutup kejadian aktif", async () => {
  const { transport, creates, updates } = makeTransport();
  const tracker = createEventTracker(transport);

  tracker.step(step({ at: 0 }), settings);
  tracker.close();
  await tracker.flush();
  tracker.step(step({ at: 10_000 }), { ...settings, threshold1: 55 });
  tracker.close();
  await tracker.flush();

  assert.equal(creates.length, 2);
  assert.equal(updates.length, 2);
  assert.equal(updates[0].finished, true);
  assert.equal(updates[1].finished, true);
});

test("Kegagalan jaringan tidak melempar error dan dicoba lagi pada langkah berikutnya", async (context) => {
  let attempts = 0;
  const warnings: typeof console.warn = console.warn;
  console.warn = () => undefined;
  context.after(() => {
    console.warn = warnings;
  });
  const { transport, updates } = makeTransport({
    create: async (input) => {
      attempts += 1;
      if (attempts === 1) throw new Error("server tidak tersedia");
      return {
        id: 1,
        update_token: "token-1",
        status_kejadian: "Berlangsung",
        jam_mulai: "10:00:00",
      };
    },
  });
  const tracker = createEventTracker(transport);

  assert.doesNotThrow(() => tracker.step(step({ at: 0 }), settings));
  await tracker.flush();
  assert.doesNotThrow(() => tracker.step(step({ at: 1000 }), settings));
  tracker.close();
  await tracker.flush();

  assert.equal(attempts, 2);
  assert.equal(updates.length, 1);
  assert.equal(updates[0].finished, true);
});
