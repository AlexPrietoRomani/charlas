(function (root, factory) {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.Buscaminas = root.Buscaminas || {};
    root.Buscaminas.UI = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  function formatThreeDigits(value) {
    const num = Number.isFinite(value) ? Math.trunc(value) : 0;
    if (num < 0) {
      const clamped = Math.min(99, Math.abs(num));
      return "-" + String(clamped).padStart(2, "0");
    }
    const clamped = Math.min(999, num);
    return String(clamped).padStart(3, "0");
  }

  function formatRecordTime(entry) {
    if (!entry || typeof entry.bestTimeSec !== "number" || !Number.isFinite(entry.bestTimeSec)) {
      return "--";
    }
    return formatThreeDigits(entry.bestTimeSec) + "s";
  }

  function resolveTheme(prefTheme, prefersDark) {
    if (prefTheme === "dark" || prefTheme === "light") {
      return prefTheme;
    }
    return prefersDark === false ? "light" : "dark";
  }

  function initApp() {
    if (typeof document === "undefined" || typeof window === "undefined") {
      return null;
    }

    const ns = window.Buscaminas || {};
    const Engine = ns.Engine;
    const Timer = ns.Timer;
    const Storage = ns.Storage;

    if (!Engine || !Timer || !Storage) {
      return null;
    }

    const els = {
      root: document.documentElement,
      difficultySelect: document.getElementById("difficulty-select"),
      customBtn: document.getElementById("custom-btn"),
      recordsBtn: document.getElementById("records-btn"),
      themeToggle: document.getElementById("theme-toggle"),
      minesCounter: document.getElementById("mines-counter"),
      timerCounter: document.getElementById("timer-counter"),
      resetBtn: document.getElementById("reset-btn"),
      statusBanner: document.getElementById("status-banner"),
      board: document.getElementById("board"),
      customModal: document.getElementById("custom-modal"),
      customForm: document.getElementById("custom-form"),
      customRows: document.getElementById("custom-rows"),
      customCols: document.getElementById("custom-cols"),
      customMines: document.getElementById("custom-mines"),
      customMinesHint: document.getElementById("custom-mines-hint"),
      customError: document.getElementById("custom-error"),
      recordsModal: document.getElementById("records-modal"),
      recordEasy: document.getElementById("record-easy"),
      recordMedium: document.getElementById("record-medium"),
      recordHard: document.getElementById("record-hard"),
      clearRecordsBtn: document.getElementById("clear-records-btn")
    };

    if (!els.board || !els.minesCounter || !els.timerCounter) {
      return null;
    }

    let customConfig = { difficultyId: "custom", rows: 12, cols: 12, mines: 20 };
    let activeConfig = Engine.DIFFICULTY_PRESETS.easy;
    let gameState = null;
    let cellButtons = [];

    const timer = Timer.createTimer((seconds) => {
      els.timerCounter.textContent = formatThreeDigits(seconds);
    });

    function applyTheme(theme) {
      els.root.setAttribute("data-theme", theme);
      const isDark = theme === "dark";
      els.themeToggle.textContent = isDark ? "☀️" : "🌙";
      els.themeToggle.setAttribute(
        "aria-label",
        isDark ? "Cambiar a tema claro" : "Cambiar a tema oscuro"
      );
    }

    function initTheme() {
      const prefs = Storage.getPreferences();
      const prefersDark =
        typeof window.matchMedia === "function"
          ? window.matchMedia("(prefers-color-scheme: dark)").matches
          : true;
      const theme = resolveTheme(prefs.theme, prefersDark);
      applyTheme(theme);
    }

    function getConfigForDifficulty(diffId) {
      if (diffId === "custom") {
        return { ...customConfig };
      }
      return Engine.DIFFICULTY_PRESETS[diffId] || Engine.DIFFICULTY_PRESETS.easy;
    }

    function updateStatusBanner(status, isNewRecord, elapsedSec) {
      const banner = els.statusBanner;
      banner.className = "status-banner";
      if (status === "won") {
        banner.classList.add("status-banner--won");
        if (isNewRecord) {
          banner.classList.add("status-banner--record");
          banner.textContent = `🏆 ¡Nuevo récord! Victoria en ${elapsedSec}s`;
        } else {
          banner.textContent = `🎉 ¡Victoria! Tiempo: ${elapsedSec}s`;
        }
      } else if (status === "lost") {
        banner.classList.add("status-banner--lost");
        banner.textContent = "💥 ¡Mina detonada! Pulsa 🙂 o R para reintentar";
      } else {
        banner.classList.add("hidden");
        banner.textContent = "";
      }
    }

    function updateHud() {
      const remaining = Engine.getRemainingMines(gameState);
      els.minesCounter.textContent = formatThreeDigits(remaining);

      if (gameState.status === "won") {
        els.resetBtn.textContent = "😎";
      } else if (gameState.status === "lost") {
        els.resetBtn.textContent = "😵";
      } else {
        els.resetBtn.textContent = "🙂";
      }
    }

    function buildCellAriaLabel(cell) {
      const pos = `Fila ${cell.row + 1}, columna ${cell.col + 1}`;
      if (cell.state === "flagged") {
        return `${pos}, con bandera`;
      }
      if (cell.state === "hidden") {
        return `${pos}, oculta`;
      }
      if (cell.hasMine) {
        return `${pos}, mina`;
      }
      return cell.adjacentMines > 0
        ? `${pos}, ${cell.adjacentMines} minas adyacentes`
        : `${pos}, vacía`;
    }

    function renderCell(cell, isLostReveal) {
      const btn = cellButtons[cell.row]?.[cell.col];
      if (!btn) return;

      btn.className = "cell";
      btn.removeAttribute("data-count");
      btn.textContent = "";

      const exploded =
        gameState.explodedCell &&
        gameState.explodedCell.row === cell.row &&
        gameState.explodedCell.col === cell.col;

      if (isLostReveal) {
        if (exploded) {
          btn.classList.add("cell--mine-hit");
          btn.textContent = "💥";
        } else if (cell.hasMine && cell.state === "flagged") {
          btn.classList.add("cell--flagged");
          btn.textContent = "🚩";
        } else if (cell.hasMine) {
          btn.classList.add("cell--mine");
          btn.textContent = "💣";
        } else if (cell.state === "flagged") {
          btn.classList.add("cell--flag-wrong");
          btn.textContent = "❌";
        } else if (cell.state === "revealed") {
          btn.classList.add("cell--revealed");
          if (cell.adjacentMines > 0) {
            btn.setAttribute("data-count", String(cell.adjacentMines));
            btn.textContent = String(cell.adjacentMines);
          }
        } else {
          btn.classList.add("cell--hidden");
        }
      } else if (cell.state === "flagged") {
        btn.classList.add("cell--flagged");
        btn.textContent = "🚩";
      } else if (cell.state === "revealed") {
        btn.classList.add("cell--revealed");
        if (cell.hasMine) {
          btn.classList.add("cell--mine");
          btn.textContent = "💣";
        } else if (cell.adjacentMines > 0) {
          btn.setAttribute("data-count", String(cell.adjacentMines));
          btn.textContent = String(cell.adjacentMines);
        }
      } else {
        btn.classList.add("cell--hidden");
      }

      btn.setAttribute("aria-label", buildCellAriaLabel(cell));
    }

    function syncAllCells(isLostReveal) {
      for (let r = 0; r < gameState.rows; r += 1) {
        for (let c = 0; c < gameState.cols; c += 1) {
          renderCell(gameState.board[r][c], isLostReveal);
        }
      }
    }

    function syncChangedCells(changed) {
      if (!Array.isArray(changed) || changed.length === 0) {
        return;
      }
      for (const item of changed) {
        const r = item.row;
        const c = item.col;
        if (gameState.board[r] && gameState.board[r][c]) {
          renderCell(gameState.board[r][c], false);
        }
      }
    }

    function renderBoardGrid() {
      const boardEl = els.board;
      boardEl.innerHTML = "";
      boardEl.style.gridTemplateColumns = `repeat(${gameState.cols}, var(--cell-size))`;
      boardEl.setAttribute("aria-rowcount", String(gameState.rows));
      boardEl.setAttribute("aria-colcount", String(gameState.cols));

      cellButtons = Array.from({ length: gameState.rows }, () => new Array(gameState.cols));
      const frag = document.createDocumentFragment();

      for (let r = 0; r < gameState.rows; r += 1) {
        for (let c = 0; c < gameState.cols; c += 1) {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "cell cell--hidden";
          btn.dataset.row = String(r);
          btn.dataset.col = String(c);
          btn.setAttribute("role", "gridcell");
          btn.setAttribute("aria-label", buildCellAriaLabel(gameState.board[r][c]));
          cellButtons[r][c] = btn;
          frag.appendChild(btn);
        }
      }

      boardEl.appendChild(frag);
    }

    function startNewGame(config) {
      activeConfig = { ...config };
      timer.stop();
      timer.reset();
      els.timerCounter.textContent = "000";
      gameState = Engine.createGame(activeConfig);
      els.difficultySelect.value = activeConfig.difficultyId;
      updateStatusBanner("idle", false, 0);
      renderBoardGrid();
      updateHud();
    }

    function handlePostAction(prevStatus, result) {
      if (prevStatus === "idle" && (gameState.status === "playing" || gameState.status === "won")) {
        timer.start();
      }

      if (gameState.status === "won") {
        timer.stop();
        const elapsed = Math.max(1, timer.getSeconds());
        syncAllCells(false);
        let isNewRecord = false;
        if (gameState.difficultyId !== "custom") {
          const recResult = Storage.saveRecordIfBest(gameState.difficultyId, elapsed);
          isNewRecord = Boolean(recResult && recResult.isNewRecord);
        }
        updateStatusBanner("won", isNewRecord, elapsed);
      } else if (gameState.status === "lost") {
        timer.stop();
        syncAllCells(true);
        updateStatusBanner("lost", false, timer.getSeconds());
      } else if (result && Array.isArray(result.changed) && result.changed.length > 0) {
        syncChangedCells(result.changed);
      }

      updateHud();
    }

    function triggerRevealOrChord(r, c) {
      if (gameState.status === "won" || gameState.status === "lost") return;
      const cell = gameState.board[r]?.[c];
      if (!cell) return;

      const prevStatus = gameState.status;
      const res =
        cell.state === "revealed"
          ? Engine.chordCell(gameState, r, c)
          : Engine.revealCell(gameState, r, c);

      handlePostAction(prevStatus, res);
    }

    function triggerFlag(r, c) {
      if (gameState.status === "won" || gameState.status === "lost") return;
      const res = Engine.toggleFlag(gameState, r, c);
      if (res && res.changed) {
        syncChangedCells(res.changed);
      }
      updateHud();
    }

    function openModal(modalEl) {
      modalEl.classList.remove("hidden");
    }

    function closeModal(modalEl) {
      modalEl.classList.add("hidden");
    }

    function updateCustomHint() {
      const r = Number(els.customRows.value) || 0;
      const c = Number(els.customCols.value) || 0;
      const maxM = Math.max(1, r * c - 9);
      els.customMinesHint.textContent = `Máximo permitido: ${maxM} minas`;
    }

    function openCustomModal() {
      els.customRows.value = String(customConfig.rows);
      els.customCols.value = String(customConfig.cols);
      els.customMines.value = String(customConfig.mines);
      els.customError.classList.add("hidden");
      els.customError.textContent = "";
      updateCustomHint();
      openModal(els.customModal);
      els.customRows.focus();
    }

    function renderRecordsModal() {
      const records = Storage.getRecords();
      els.recordEasy.textContent = formatRecordTime(records.easy);
      els.recordMedium.textContent = formatRecordTime(records.medium);
      els.recordHard.textContent = formatRecordTime(records.hard);
    }

    function openRecordsModal() {
      renderRecordsModal();
      openModal(els.recordsModal);
    }

    // Delegación de eventos en el tablero
    els.board.addEventListener("click", (e) => {
      const btn = e.target.closest(".cell");
      if (!btn) return;
      const r = Number(btn.dataset.row);
      const c = Number(btn.dataset.col);
      triggerRevealOrChord(r, c);
    });

    els.board.addEventListener("contextmenu", (e) => {
      const btn = e.target.closest(".cell");
      if (!btn) return;
      e.preventDefault();
      const r = Number(btn.dataset.row);
      const c = Number(btn.dataset.col);
      triggerFlag(r, c);
    });

    els.board.addEventListener("keydown", (e) => {
      const btn = e.target.closest(".cell");
      if (!btn) return;
      const r = Number(btn.dataset.row);
      const c = Number(btn.dataset.col);

      let nextR = r;
      let nextC = c;
      if (e.key === "ArrowUp") nextR = Math.max(0, r - 1);
      else if (e.key === "ArrowDown") nextR = Math.min(gameState.rows - 1, r + 1);
      else if (e.key === "ArrowLeft") nextC = Math.max(0, c - 1);
      else if (e.key === "ArrowRight") nextC = Math.min(gameState.cols - 1, c + 1);

      if (nextR !== r || nextC !== c) {
        e.preventDefault();
        cellButtons[nextR]?.[nextC]?.focus();
        return;
      }

      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerRevealOrChord(r, c);
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        triggerFlag(r, c);
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (!els.customModal.classList.contains("hidden")) {
          closeModal(els.customModal);
          els.difficultySelect.value = activeConfig.difficultyId;
        }
        if (!els.recordsModal.classList.contains("hidden")) {
          closeModal(els.recordsModal);
        }
        return;
      }

      const tag = e.target && e.target.tagName ? e.target.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select") return;
      if (!els.customModal.classList.contains("hidden") || !els.recordsModal.classList.contains("hidden")) {
        return;
      }

      if (e.key === "r" || e.key === "R") {
        e.preventDefault();
        startNewGame(activeConfig);
      }
    });

    els.resetBtn.addEventListener("click", () => {
      startNewGame(activeConfig);
    });

    els.difficultySelect.addEventListener("change", () => {
      const selected = els.difficultySelect.value;
      if (selected === "custom") {
        openCustomModal();
        return;
      }
      Storage.savePreferences({ lastDifficulty: selected });
      startNewGame(getConfigForDifficulty(selected));
    });

    els.customBtn.addEventListener("click", openCustomModal);
    els.recordsBtn.addEventListener("click", openRecordsModal);

    els.themeToggle.addEventListener("click", () => {
      const current = els.root.getAttribute("data-theme") === "light" ? "light" : "dark";
      const next = current === "dark" ? "light" : "dark";
      applyTheme(next);
      Storage.savePreferences({ theme: next });
    });

    els.customRows.addEventListener("input", updateCustomHint);
    els.customCols.addEventListener("input", updateCustomHint);

    els.customForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const rows = Number(els.customRows.value);
      const cols = Number(els.customCols.value);
      const mines = Number(els.customMines.value);

      const validation = Engine.validateConfig(rows, cols, mines);
      if (!validation.valid) {
        els.customError.textContent = validation.error || "Configuración inválida.";
        els.customError.classList.remove("hidden");
        return;
      }

      els.customError.classList.add("hidden");
      customConfig = { difficultyId: "custom", rows, cols, mines };
      Storage.savePreferences({ lastDifficulty: "custom" });
      closeModal(els.customModal);
      startNewGame(customConfig);
    });

    els.clearRecordsBtn.addEventListener("click", () => {
      Storage.clearRecords();
      renderRecordsModal();
    });

    document.addEventListener("click", (e) => {
      const closeTarget = e.target.closest("[data-close-modal]");
      if (!closeTarget) return;
      const modalId = closeTarget.getAttribute("data-close-modal");
      const modalEl = document.getElementById(modalId);
      if (modalEl) {
        closeModal(modalEl);
        if (modalId === "custom-modal") {
          els.difficultySelect.value = activeConfig.difficultyId;
        }
      }
    });

    initTheme();
    const prefs = Storage.getPreferences();
    const initialDiff = prefs.lastDifficulty || "easy";
    startNewGame(getConfigForDifficulty(initialDiff));

    return {
      startNewGame,
      getGameState: () => gameState
    };
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initApp);
    } else {
      initApp();
    }
  }

  return {
    formatThreeDigits,
    formatRecordTime,
    resolveTheme,
    initApp
  };
});
