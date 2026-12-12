"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const Storage = require("../../js/storage.js");

function createFakeLocalStorage(initialData = {}) {
  const map = new Map(Object.entries(initialData));
  return {
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    setItem(key, value) {
      map.set(key, String(value));
    },
    removeItem(key) {
      map.delete(key);
    },
    _dump() {
      return Object.fromEntries(map.entries());
    },
  };
}

describe("Buscaminas.Storage", () => {
  it("expone STORAGE_KEYS congeladas y la API directa en module.exports", () => {
    assert.equal(Storage.STORAGE_KEYS.RECORDS, "buscaminas.records.v1");
    assert.equal(Storage.STORAGE_KEYS.PREFS, "buscaminas.prefs.v1");
    assert.equal(Object.isFrozen(Storage.STORAGE_KEYS), true);

    assert.equal(typeof Storage.createStorage, "function");
    assert.equal(typeof Storage.getRecords, "function");
    assert.equal(typeof Storage.saveRecordIfBest, "function");
    assert.equal(typeof Storage.clearRecords, "function");
    assert.equal(typeof Storage.getPreferences, "function");
    assert.equal(typeof Storage.savePreferences, "function");
  });

  it("expone window.Buscaminas.Storage en entorno navegador (IIFE + UMD)", () => {
    const fakeLocalStorage = createFakeLocalStorage();
    const sandbox = {
      window: { localStorage: fakeLocalStorage },
      Number,
      Object,
      Map,
      Math,
      Date,
      JSON,
      String,
    };
    const code = fs.readFileSync(path.join(__dirname, "../../js/storage.js"), "utf8");
    vm.runInNewContext(code, sandbox);

    assert.ok(sandbox.window.Buscaminas);
    assert.ok(sandbox.window.Buscaminas.Storage);
    assert.equal(sandbox.window.Buscaminas.Storage.STORAGE_KEYS.RECORDS, "buscaminas.records.v1");
    const res = sandbox.window.Buscaminas.Storage.saveRecordIfBest("easy", 19, "2026-11-18T10:00:00.000Z");
    assert.equal(res.isNewRecord, true);
    assert.equal(res.records.easy.bestTimeSec, 19);
  });

  it("flujo normal de récords y UPSERT condicional (mejor sí, igual/peor no)", () => {
    const backend = createFakeLocalStorage();
    const storage = Storage.createStorage(backend);

    assert.deepEqual(storage.getRecords(), { easy: null, medium: null, hard: null });

    const first = storage.saveRecordIfBest("easy", 45, "2026-11-18T20:00:00.000Z");
    assert.equal(first.isNewRecord, true);
    assert.deepEqual(first.records.easy, { bestTimeSec: 45, achievedAt: "2026-11-18T20:00:00.000Z" });

    const persisted = JSON.parse(backend.getItem(Storage.STORAGE_KEYS.RECORDS));
    assert.equal(persisted.version, 1);
    assert.equal(persisted.records.easy.bestTimeSec, 45);

    const equal = storage.saveRecordIfBest("easy", 45, "2026-11-18T20:05:00.000Z");
    assert.equal(equal.isNewRecord, false);
    assert.equal(equal.records.easy.bestTimeSec, 45);

    const worse = storage.saveRecordIfBest("easy", 60, "2026-11-18T20:10:00.000Z");
    assert.equal(worse.isNewRecord, false);
    assert.equal(worse.records.easy.bestTimeSec, 45);

    const better = storage.saveRecordIfBest("easy", 30, "2026-11-18T20:15:00.000Z");
    assert.equal(better.isNewRecord, true);
    assert.deepEqual(better.records.easy, { bestTimeSec: 30, achievedAt: "2026-11-18T20:15:00.000Z" });
  });

  it("sanitiza timeSec a entero 1..999 y rechaza valores no finitos", () => {
    const backend = createFakeLocalStorage();
    const storage = Storage.createStorage(backend);

    const low = storage.saveRecordIfBest("easy", 0, "2026-11-18T20:00:00.000Z");
    assert.equal(low.isNewRecord, true);
    assert.equal(low.records.easy.bestTimeSec, 1);

    const high = storage.saveRecordIfBest("medium", 1500.7, "2026-11-18T20:00:00.000Z");
    assert.equal(high.isNewRecord, true);
    assert.equal(high.records.medium.bestTimeSec, 999);

    const decimal = storage.saveRecordIfBest("hard", 42.9, "2026-11-18T20:00:00.000Z");
    assert.equal(decimal.isNewRecord, true);
    assert.equal(decimal.records.hard.bestTimeSec, 42);

    const invalid = storage.saveRecordIfBest("hard", NaN, "2026-11-18T20:00:00.000Z");
    assert.equal(invalid.isNewRecord, false);
    assert.equal(invalid.records.hard.bestTimeSec, 42);
  });

  it("excluye custom y dificultades desconocidas sin escribir en storage", () => {
    const backend = createFakeLocalStorage();
    const storage = Storage.createStorage(backend);

    const customRes = storage.saveRecordIfBest("custom", 12, "2026-11-18T20:00:00.000Z");
    assert.equal(customRes.isNewRecord, false);
    assert.deepEqual(customRes.records, { easy: null, medium: null, hard: null });
    assert.equal(backend.getItem(Storage.STORAGE_KEYS.RECORDS), null);

    const unknownRes = storage.saveRecordIfBest("nightmare", 10);
    assert.equal(unknownRes.isNewRecord, false);
    assert.equal(backend.getItem(Storage.STORAGE_KEYS.RECORDS), null);
  });

  it("clearRecords reinicia easy, medium y hard a null y persiste", () => {
    const backend = createFakeLocalStorage();
    const storage = Storage.createStorage(backend);

    storage.saveRecordIfBest("easy", 15);
    storage.saveRecordIfBest("medium", 80);
    storage.saveRecordIfBest("hard", 200);

    const cleared = storage.clearRecords();
    assert.deepEqual(cleared, { easy: null, medium: null, hard: null });
    assert.deepEqual(storage.getRecords(), { easy: null, medium: null, hard: null });

    const raw = JSON.parse(backend.getItem(Storage.STORAGE_KEYS.RECORDS));
    assert.deepEqual(raw, { version: 1, records: { easy: null, medium: null, hard: null } });
  });

  it("gestiona preferencias con fusión parcial y validación estricta", () => {
    const backend = createFakeLocalStorage();
    const storage = Storage.createStorage(backend);

    assert.deepEqual(storage.getPreferences(), { theme: null, lastDifficulty: "easy" });

    const p1 = storage.savePreferences({ theme: "dark" });
    assert.deepEqual(p1, { theme: "dark", lastDifficulty: "easy" });

    const p2 = storage.savePreferences({ lastDifficulty: "custom" });
    assert.deepEqual(p2, { theme: "dark", lastDifficulty: "custom" });

    const p3 = storage.savePreferences({ theme: "neon", lastDifficulty: "ultra" });
    assert.deepEqual(p3, { theme: "dark", lastDifficulty: "custom" });
    assert.deepEqual(storage.getPreferences(), { theme: "dark", lastDifficulty: "custom" });
  });

  it("resiliencia ante JSON corrupto y valores fuera de dominio", () => {
    const backend = createFakeLocalStorage({
      [Storage.STORAGE_KEYS.RECORDS]: "{corrupt-json",
      [Storage.STORAGE_KEYS.PREFS]: "not-json!!!",
    });
    const storage = Storage.createStorage(backend);

    assert.deepEqual(storage.getRecords(), { easy: null, medium: null, hard: null });
    assert.deepEqual(storage.getPreferences(), { theme: null, lastDifficulty: "easy" });

    // Parcialmente corrupto: preserva medium válido y descarta easy inválido
    backend.setItem(
      Storage.STORAGE_KEYS.RECORDS,
      JSON.stringify({
        version: 1,
        records: {
          easy: { bestTimeSec: 1200, achievedAt: "2026-11-18T20:00:00.000Z" },
          medium: { bestTimeSec: 55, achievedAt: "2026-11-18T20:00:00.000Z" },
          hard: { bestTimeSec: 10, achievedAt: "" },
        },
      })
    );
    backend.setItem(
      Storage.STORAGE_KEYS.PREFS,
      JSON.stringify({ version: 1, theme: "sepia", lastDifficulty: "invalid" })
    );

    assert.deepEqual(storage.getRecords(), {
      easy: null,
      medium: { bestTimeSec: 55, achievedAt: "2026-11-18T20:00:00.000Z" },
      hard: null,
    });
    assert.deepEqual(storage.getPreferences(), { theme: null, lastDifficulty: "easy" });
  });

  it("hace fallback transparente a RAM cuando el backend lanza SecurityError o QuotaExceededError", () => {
    const blockedBackend = {
      getItem() {
        const err = new Error("Access is denied");
        err.name = "SecurityError";
        throw err;
      },
      setItem() {
        const err = new Error("Access is denied");
        err.name = "SecurityError";
        throw err;
      },
      removeItem() {
        const err = new Error("Access is denied");
        err.name = "SecurityError";
        throw err;
      },
    };

    const storage = Storage.createStorage(blockedBackend);
    assert.deepEqual(storage.getRecords(), { easy: null, medium: null, hard: null });

    const r1 = storage.saveRecordIfBest("easy", 25, "2026-11-18T20:00:00.000Z");
    assert.equal(r1.isNewRecord, true);
    assert.equal(storage.getRecords().easy.bestTimeSec, 25);

    storage.savePreferences({ theme: "light", lastDifficulty: "hard" });
    assert.deepEqual(storage.getPreferences(), { theme: "light", lastDifficulty: "hard" });

    // También si falla en tiempo de escritura por QuotaExceededError tras pasar la sonda inicial
    let probeDone = false;
    const quotaBackend = {
      getItem() {
        return null;
      },
      setItem() {
        if (!probeDone) return;
        const err = new Error("Quota exceeded");
        err.name = "QuotaExceededError";
        throw err;
      },
      removeItem() {
        probeDone = true;
      },
    };

    const quotaStorage = Storage.createStorage(quotaBackend);
    const r2 = quotaStorage.saveRecordIfBest("medium", 70, "2026-11-18T20:00:00.000Z");
    assert.equal(r2.isNewRecord, true);
    assert.equal(quotaStorage.getRecords().medium.bestTimeSec, 70);
  });

  it("simulación de usuario: 3 victorias (45s -> 60s -> 30s) + tema + recarga + limpiar récords", () => {
    const persistentBackend = createFakeLocalStorage();

    // Sesión 1
    const session1 = Storage.createStorage(persistentBackend);
    assert.equal(session1.saveRecordIfBest("easy", 45, "2026-11-18T20:01:00.000Z").isNewRecord, true);
    assert.equal(session1.saveRecordIfBest("easy", 60, "2026-11-18T20:02:00.000Z").isNewRecord, false);
    assert.equal(session1.saveRecordIfBest("easy", 30, "2026-11-18T20:03:00.000Z").isNewRecord, true);
    session1.savePreferences({ theme: "dark", lastDifficulty: "easy" });

    // Recarga simulada (nueva instancia sobre el mismo backend)
    const session2 = Storage.createStorage(persistentBackend);
    assert.equal(session2.getRecords().easy.bestTimeSec, 30);
    assert.deepEqual(session2.getPreferences(), { theme: "dark", lastDifficulty: "easy" });

    // Limpiar récords y recargar
    session2.clearRecords();
    const session3 = Storage.createStorage(persistentBackend);
    assert.deepEqual(session3.getRecords(), { easy: null, medium: null, hard: null });
    assert.deepEqual(session3.getPreferences(), { theme: "dark", lastDifficulty: "easy" });
  });
});
