(function (root) {
  "use strict";

  var STORAGE_KEYS = Object.freeze({
    RECORDS: "buscaminas.records.v1",
    PREFS: "buscaminas.prefs.v1",
  });

  var SCHEMA_VERSION = 1;
  var STANDARD_DIFFICULTIES = ["easy", "medium", "hard"];
  var ALL_DIFFICULTIES = ["easy", "medium", "hard", "custom"];
  var VALID_THEMES = ["dark", "light"];

  function createMemoryBackend() {
    var store = new Map();
    return {
      getItem: function (key) {
        return store.has(key) ? store.get(key) : null;
      },
      setItem: function (key, value) {
        store.set(key, String(value));
      },
      removeItem: function (key) {
        store.delete(key);
      },
    };
  }

  function isStorageUsable(candidate) {
    if (
      !candidate ||
      typeof candidate.getItem !== "function" ||
      typeof candidate.setItem !== "function" ||
      typeof candidate.removeItem !== "function"
    ) {
      return false;
    }
    var probeKey = "__buscaminas_storage_probe__";
    try {
      candidate.setItem(probeKey, "1");
      candidate.removeItem(probeKey);
      return true;
    } catch (_) {
      return false;
    }
  }

  function resolveInitialBackend(injectedBackend) {
    if (injectedBackend !== undefined) {
      return isStorageUsable(injectedBackend) ? injectedBackend : createMemoryBackend();
    }
    try {
      if (typeof window !== "undefined" && isStorageUsable(window.localStorage)) {
        return window.localStorage;
      }
    } catch (_) {
      // Accessing window.localStorage can throw SecurityError in restricted contexts.
    }
    return createMemoryBackend();
  }

  function isStandardDifficulty(id) {
    return STANDARD_DIFFICULTIES.indexOf(id) !== -1;
  }

  function isValidDifficulty(id) {
    return ALL_DIFFICULTIES.indexOf(id) !== -1;
  }

  function isValidTheme(theme) {
    return VALID_THEMES.indexOf(theme) !== -1;
  }

  function emptyRecords() {
    return { easy: null, medium: null, hard: null };
  }

  function sanitizeRecordEntry(entry) {
    if (!entry || typeof entry !== "object") {
      return null;
    }
    var bestTimeSec = entry.bestTimeSec;
    var achievedAt = entry.achievedAt;
    if (
      !Number.isInteger(bestTimeSec) ||
      bestTimeSec < 1 ||
      bestTimeSec > 999 ||
      typeof achievedAt !== "string" ||
      achievedAt.trim().length === 0
    ) {
      return null;
    }
    return {
      bestTimeSec: bestTimeSec,
      achievedAt: achievedAt,
    };
  }

  function cloneRecords(records) {
    return {
      easy: records.easy ? { bestTimeSec: records.easy.bestTimeSec, achievedAt: records.easy.achievedAt } : null,
      medium: records.medium ? { bestTimeSec: records.medium.bestTimeSec, achievedAt: records.medium.achievedAt } : null,
      hard: records.hard ? { bestTimeSec: records.hard.bestTimeSec, achievedAt: records.hard.achievedAt } : null,
    };
  }

  function createStorage(backend) {
    var activeBackend = resolveInitialBackend(backend);

    function safeGetItem(key) {
      try {
        return activeBackend.getItem(key);
      } catch (_) {
        activeBackend = createMemoryBackend();
        return activeBackend.getItem(key);
      }
    }

    function safeSetItem(key, value) {
      try {
        activeBackend.setItem(key, value);
      } catch (_) {
        activeBackend = createMemoryBackend();
        activeBackend.setItem(key, value);
      }
    }

    function getRecords() {
      var raw = safeGetItem(STORAGE_KEYS.RECORDS);
      if (typeof raw !== "string" || raw.length === 0) {
        return emptyRecords();
      }
      var parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        return emptyRecords();
      }
      if (!parsed || typeof parsed !== "object" || parsed.version !== SCHEMA_VERSION || !parsed.records || typeof parsed.records !== "object") {
        return emptyRecords();
      }
      return {
        easy: sanitizeRecordEntry(parsed.records.easy),
        medium: sanitizeRecordEntry(parsed.records.medium),
        hard: sanitizeRecordEntry(parsed.records.hard),
      };
    }

    function saveRecordIfBest(difficultyId, timeSec, nowIso) {
      var current = getRecords();
      if (!isStandardDifficulty(difficultyId)) {
        return { isNewRecord: false, records: cloneRecords(current) };
      }
      var numeric = Number(timeSec);
      if (!Number.isFinite(numeric)) {
        return { isNewRecord: false, records: cloneRecords(current) };
      }
      var seconds = Math.max(1, Math.min(999, Math.floor(numeric)));
      var prev = current[difficultyId];
      if (!prev || seconds < prev.bestTimeSec) {
        var timestamp = typeof nowIso === "string" && nowIso.trim().length > 0 ? nowIso : new Date().toISOString();
        current[difficultyId] = {
          bestTimeSec: seconds,
          achievedAt: timestamp,
        };
        safeSetItem(
          STORAGE_KEYS.RECORDS,
          JSON.stringify({
            version: SCHEMA_VERSION,
            records: current,
          })
        );
        return { isNewRecord: true, records: cloneRecords(current) };
      }
      return { isNewRecord: false, records: cloneRecords(current) };
    }

    function clearRecords() {
      var cleared = emptyRecords();
      safeSetItem(
        STORAGE_KEYS.RECORDS,
        JSON.stringify({
          version: SCHEMA_VERSION,
          records: cleared,
        })
      );
      return cleared;
    }

    function getPreferences() {
      var defaults = { theme: null, lastDifficulty: "easy" };
      var raw = safeGetItem(STORAGE_KEYS.PREFS);
      if (typeof raw !== "string" || raw.length === 0) {
        return defaults;
      }
      var parsed;
      try {
        parsed = JSON.parse(raw);
      } catch (_) {
        return defaults;
      }
      if (!parsed || typeof parsed !== "object") {
        return defaults;
      }
      if (parsed.version !== undefined && parsed.version !== SCHEMA_VERSION) {
        return defaults;
      }
      return {
        theme: isValidTheme(parsed.theme) ? parsed.theme : null,
        lastDifficulty: isValidDifficulty(parsed.lastDifficulty) ? parsed.lastDifficulty : "easy",
      };
    }

    function savePreferences(partial) {
      var current = getPreferences();
      var next = {
        theme: current.theme,
        lastDifficulty: current.lastDifficulty,
      };
      if (partial && typeof partial === "object") {
        if (isValidTheme(partial.theme)) {
          next.theme = partial.theme;
        }
        if (isValidDifficulty(partial.lastDifficulty)) {
          next.lastDifficulty = partial.lastDifficulty;
        }
      }
      safeSetItem(
        STORAGE_KEYS.PREFS,
        JSON.stringify({
          version: SCHEMA_VERSION,
          theme: next.theme,
          lastDifficulty: next.lastDifficulty,
        })
      );
      return {
        theme: next.theme,
        lastDifficulty: next.lastDifficulty,
      };
    }

    return {
      getRecords: getRecords,
      saveRecordIfBest: saveRecordIfBest,
      clearRecords: clearRecords,
      getPreferences: getPreferences,
      savePreferences: savePreferences,
    };
  }

  var defaultInstance = null;

  function getDefaultInstance() {
    if (!defaultInstance) {
      defaultInstance = createStorage();
    }
    return defaultInstance;
  }

  var StorageApi = {
    STORAGE_KEYS: STORAGE_KEYS,
    createStorage: createStorage,
    getRecords: function () {
      return getDefaultInstance().getRecords();
    },
    saveRecordIfBest: function (difficultyId, timeSec, nowIso) {
      return getDefaultInstance().saveRecordIfBest(difficultyId, timeSec, nowIso);
    },
    clearRecords: function () {
      return getDefaultInstance().clearRecords();
    },
    getPreferences: function () {
      return getDefaultInstance().getPreferences();
    },
    savePreferences: function (partial) {
      return getDefaultInstance().savePreferences(partial);
    },
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = StorageApi;
  }

  if (root) {
    root.Buscaminas = root.Buscaminas || {};
    root.Buscaminas.Storage = StorageApi;
  }
})(typeof window !== "undefined" ? window : null);
