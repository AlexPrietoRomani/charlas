/**
 * Motor de dominio puro para Buscaminas Zero-Install.
 * Sin dependencias externas ni acceso a DOM o almacenamiento del navegador.
 * Compatible con navegador (script clásico vía Buscaminas.Engine) y Node.js (UMD).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Buscaminas = root.Buscaminas || {};
    root.Buscaminas.Engine = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  /**
   * Presets clásicos de dificultad.
   */
  const DIFFICULTY_PRESETS = Object.freeze({
    easy: Object.freeze({ id: "easy", rows: 9, cols: 9, mines: 10 }),
    medium: Object.freeze({ id: "medium", rows: 16, cols: 16, mines: 40 }),
    hard: Object.freeze({ id: "hard", rows: 16, cols: 30, mines: 99 }),
  });

  const MIN_ROWS = 5;
  const MAX_ROWS = 30;
  const MIN_COLS = 5;
  const MAX_COLS = 40;
  const SAFE_ZONE_CELLS = 9;

  function toStrictInteger(value) {
    if (typeof value === "boolean" || value === null || value === undefined || value === "") {
      return NaN;
    }
    const num = Number(value);
    return Number.isInteger(num) ? num : NaN;
  }

  /**
   * Valida dimensiones y cantidad de minas de un tablero.
   * @param {number} rows
   * @param {number} cols
   * @param {number} mines
   * @returns {{ valid: boolean, error: string | null }}
   */
  function validateConfig(rows, cols, mines) {
    const r = toStrictInteger(rows);
    const c = toStrictInteger(cols);
    const m = toStrictInteger(mines);

    if (!Number.isInteger(r) || r < MIN_ROWS || r > MAX_ROWS) {
      return { valid: false, error: `Filas debe ser un entero entre ${MIN_ROWS} y ${MAX_ROWS}.` };
    }
    if (!Number.isInteger(c) || c < MIN_COLS || c > MAX_COLS) {
      return { valid: false, error: `Columnas debe ser un entero entre ${MIN_COLS} y ${MAX_COLS}.` };
    }

    const maxMines = r * c - SAFE_ZONE_CELLS;
    if (!Number.isInteger(m) || m < 1 || m > maxMines) {
      return { valid: false, error: `Minas debe ser un entero entre 1 y ${maxMines}.` };
    }

    return { valid: true, error: null };
  }

  /**
   * Devuelve las coordenadas vecinas válidas en las 8 direcciones.
   * @param {number} rows
   * @param {number} cols
   * @param {number} row
   * @param {number} col
   * @returns {Array<[number, number]>}
   */
  function getNeighbors(rows, cols, row, col) {
    const neighbors = [];
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (dr === 0 && dc === 0) continue;
        const nr = row + dr;
        const nc = col + dc;
        if (nr >= 0 && nr < rows && nc >= 0 && nc < cols) {
          neighbors.push([nr, nc]);
        }
      }
    }
    return neighbors;
  }

  function isInBounds(state, row, col) {
    return (
      Number.isInteger(row) &&
      Number.isInteger(col) &&
      row >= 0 &&
      row < state.rows &&
      col >= 0 &&
      col < state.cols
    );
  }

  function isTerminalStatus(status) {
    return status === "won" || status === "lost";
  }

  /**
   * Crea un estado de partida limpio en estado "idle" sin minas colocadas.
   * @param {{ id?: string, difficultyId?: string, rows: number, cols: number, mines: number } | string} config
   */
  function createGame(config) {
    const resolved = typeof config === "string" ? DIFFICULTY_PRESETS[config] : config;
    if (!resolved || typeof resolved !== "object") {
      throw new Error("Configuración de partida inválida.");
    }

    const validation = validateConfig(resolved.rows, resolved.cols, resolved.mines);
    if (!validation.valid) {
      throw new Error(validation.error);
    }

    const rows = Number(resolved.rows);
    const cols = Number(resolved.cols);
    const mines = Number(resolved.mines);
    const difficultyId = resolved.id || resolved.difficultyId || "custom";

    const board = [];
    for (let r = 0; r < rows; r++) {
      const rowCells = [];
      for (let c = 0; c < cols; c++) {
        rowCells.push({
          row: r,
          col: c,
          hasMine: false,
          adjacentMines: 0,
          state: "hidden",
        });
      }
      board.push(rowCells);
    }

    return {
      difficultyId,
      rows,
      cols,
      mines,
      board,
      status: "idle",
      minesPlaced: false,
      revealedCount: 0,
      flaggedCount: 0,
      explodedCell: null,
    };
  }

  /**
   * Calcula `adjacentMines` para todas las celdas del tablero.
   * @param {object} state
   */
  function computeAdjacentCounts(state) {
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        const cell = state.board[r][c];
        if (cell.hasMine) {
          cell.adjacentMines = 0;
          continue;
        }
        let count = 0;
        const neighbors = getNeighbors(state.rows, state.cols, r, c);
        for (let i = 0; i < neighbors.length; i++) {
          const [nr, nc] = neighbors[i];
          if (state.board[nr][nc].hasMine) {
            count++;
          }
        }
        cell.adjacentMines = count;
      }
    }
  }

  /**
   * Coloca minas usando Fisher-Yates excluyendo la zona 3x3 centrada en (safeRow, safeCol).
   * Acepta un PRNG `rng` o una lista explícita de coordenadas `[row, col]` para fixtures.
   * @param {object} state
   * @param {number} safeRow
   * @param {number} safeCol
   * @param {Function | Array<[number, number]>} [rng=Math.random]
   */
  function placeMines(state, safeRow, safeCol, rng) {
    if (state.minesPlaced) {
      return;
    }

    if (Array.isArray(rng)) {
      if (rng.length !== state.mines) {
        throw new Error(`Se esperaban ${state.mines} coordenadas de mina, recibidas ${rng.length}.`);
      }
      for (let i = 0; i < rng.length; i++) {
        const [mr, mc] = rng[i];
        if (!isInBounds(state, mr, mc)) {
          throw new Error(`Coordenada de mina fuera de rango: (${mr}, ${mc}).`);
        }
        if (Math.abs(mr - safeRow) <= 1 && Math.abs(mc - safeCol) <= 1) {
          throw new Error(`Mina en zona segura 3x3 prohibida: (${mr}, ${mc}).`);
        }
        state.board[mr][mc].hasMine = true;
      }
    } else {
      const randomFn = typeof rng === "function" ? rng : Math.random;
      const candidates = [];
      for (let r = 0; r < state.rows; r++) {
        for (let c = 0; c < state.cols; c++) {
          if (Math.abs(r - safeRow) <= 1 && Math.abs(c - safeCol) <= 1) {
            continue;
          }
          candidates.push([r, c]);
        }
      }

      for (let i = 0; i < state.mines; i++) {
        const offset = Math.floor(randomFn() * (candidates.length - i));
        const j = Math.min(candidates.length - 1, i + Math.max(0, offset));
        const tmp = candidates[i];
        candidates[i] = candidates[j];
        candidates[j] = tmp;
        const [mr, mc] = candidates[i];
        state.board[mr][mc].hasMine = true;
      }
    }

    computeAdjacentCounts(state);
    state.minesPlaced = true;
  }

  /**
   * Expande celdas seguras mediante BFS iterativo con cola indexada (sin recursión).
   */
  function floodReveal(state, startRow, startCol, changed) {
    const queue = [[startRow, startCol]];
    const queued = new Uint8Array(state.rows * state.cols);
    queued[startRow * state.cols + startCol] = 1;
    let head = 0;

    while (head < queue.length) {
      const [r, c] = queue[head++];
      const cell = state.board[r][c];
      if (cell.state !== "hidden" || cell.hasMine) {
        continue;
      }

      cell.state = "revealed";
      state.revealedCount++;
      changed.push(cell);

      if (cell.adjacentMines === 0) {
        const neighbors = getNeighbors(state.rows, state.cols, r, c);
        for (let i = 0; i < neighbors.length; i++) {
          const [nr, nc] = neighbors[i];
          const idx = nr * state.cols + nc;
          if (!queued[idx] && state.board[nr][nc].state === "hidden") {
            queued[idx] = 1;
            queue.push([nr, nc]);
          }
        }
      }
    }
  }

  function autoFlagRemainingMines(state, changed) {
    for (let r = 0; r < state.rows; r++) {
      for (let c = 0; c < state.cols; c++) {
        const cell = state.board[r][c];
        if (cell.hasMine && cell.state === "hidden") {
          cell.state = "flagged";
          state.flaggedCount++;
          changed.push(cell);
        }
      }
    }
  }

  /**
   * Revela una celda; en primer clic coloca minas, ejecuta BFS en ceros y evalúa victoria/derrota.
   * @param {object} state
   * @param {number} row
   * @param {number} col
   * @param {Function | Array<[number, number]>} [rng]
   * @returns {{ status: string, changed: Array<object>, explodedCell: { row: number, col: number } | null }}
   */
  function revealCell(state, row, col, rng) {
    if (!state || isTerminalStatus(state.status) || !isInBounds(state, row, col)) {
      return {
        status: state ? state.status : "idle",
        changed: [],
        explodedCell: state ? state.explodedCell : null,
      };
    }

    const cell = state.board[row][col];
    if (cell.state === "revealed" || cell.state === "flagged") {
      return {
        status: state.status,
        changed: [],
        explodedCell: state.explodedCell,
      };
    }

    if (state.status === "idle" || !state.minesPlaced) {
      placeMines(state, row, col, rng);
      state.status = "playing";
    }

    const changed = [];
    if (cell.hasMine) {
      cell.state = "revealed";
      state.status = "lost";
      state.explodedCell = { row, col };
      changed.push(cell);
      return {
        status: state.status,
        changed,
        explodedCell: state.explodedCell,
      };
    }

    floodReveal(state, row, col, changed);

    const totalSafeCells = state.rows * state.cols - state.mines;
    if (state.revealedCount === totalSafeCells) {
      state.status = "won";
      autoFlagRemainingMines(state, changed);
    }

    return {
      status: state.status,
      changed,
      explodedCell: state.explodedCell,
    };
  }

  /**
   * Alterna bandera ("hidden" <-> "flagged") en una celda no revelada.
   * @param {object} state
   * @param {number} row
   * @param {number} col
   * @returns {{ status: string, changed: Array<object>, flaggedCount: number }}
   */
  function toggleFlag(state, row, col) {
    if (!state || isTerminalStatus(state.status) || !isInBounds(state, row, col)) {
      return {
        status: state ? state.status : "idle",
        changed: [],
        flaggedCount: state ? state.flaggedCount : 0,
      };
    }

    const cell = state.board[row][col];
    if (cell.state === "revealed") {
      return {
        status: state.status,
        changed: [],
        flaggedCount: state.flaggedCount,
      };
    }

    if (cell.state === "hidden") {
      cell.state = "flagged";
      state.flaggedCount++;
    } else if (cell.state === "flagged") {
      cell.state = "hidden";
      state.flaggedCount--;
    }

    return {
      status: state.status,
      changed: [cell],
      flaggedCount: state.flaggedCount,
    };
  }

  /**
   * Ejecuta chording sobre una celda revelada cuando sus banderas vecinas igualan `adjacentMines`.
   * @param {object} state
   * @param {number} row
   * @param {number} col
   * @returns {{ status: string, changed: Array<object>, explodedCell: { row: number, col: number } | null }}
   */
  function chordCell(state, row, col) {
    if (!state || isTerminalStatus(state.status) || !isInBounds(state, row, col)) {
      return {
        status: state ? state.status : "idle",
        changed: [],
        explodedCell: state ? state.explodedCell : null,
      };
    }

    const cell = state.board[row][col];
    if (cell.state !== "revealed" || cell.adjacentMines <= 0) {
      return {
        status: state.status,
        changed: [],
        explodedCell: state.explodedCell,
      };
    }

    const neighbors = getNeighbors(state.rows, state.cols, row, col);
    let adjacentFlags = 0;
    for (let i = 0; i < neighbors.length; i++) {
      const [nr, nc] = neighbors[i];
      if (state.board[nr][nc].state === "flagged") {
        adjacentFlags++;
      }
    }

    if (adjacentFlags !== cell.adjacentMines) {
      return {
        status: state.status,
        changed: [],
        explodedCell: state.explodedCell,
      };
    }

    const changed = [];
    for (let i = 0; i < neighbors.length; i++) {
      const [nr, nc] = neighbors[i];
      if (state.board[nr][nc].state === "hidden") {
        const res = revealCell(state, nr, nc);
        for (let k = 0; k < res.changed.length; k++) {
          changed.push(res.changed[k]);
        }
      }
    }

    return {
      status: state.status,
      changed,
      explodedCell: state.explodedCell,
    };
  }

  /**
   * Calcula minas restantes (permite valores negativos si hay más banderas que minas).
   * @param {object} state
   * @returns {number}
   */
  function getRemainingMines(state) {
    return state.mines - state.flaggedCount;
  }

  return {
    DIFFICULTY_PRESETS,
    validateConfig,
    createGame,
    placeMines,
    revealCell,
    toggleFlag,
    chordCell,
    getRemainingMines,
  };
});
