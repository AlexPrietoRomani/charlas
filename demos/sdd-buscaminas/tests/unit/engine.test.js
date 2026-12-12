const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const Engine = require("../../js/engine.js");
const Timer = require("../../js/timer.js");

function createSeededRng(seed) {
  let s = seed >>> 0;
  return function () {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

describe("Engine - Pureza y Contrato", () => {
  it("no contiene referencias a document, window ni localStorage", () => {
    const source = fs.readFileSync(
      path.resolve(__dirname, "../../js/engine.js"),
      "utf8"
    );
    assert.equal(/\bdocument\b/.test(source), false);
    assert.equal(/\bwindow\b/.test(source), false);
    assert.equal(/\blocalStorage\b/.test(source), false);
  });

  it("expone DIFFICULTY_PRESETS congelados con dimensiones exactas", () => {
    assert.deepEqual(Engine.DIFFICULTY_PRESETS.easy, {
      id: "easy",
      rows: 9,
      cols: 9,
      mines: 10,
    });
    assert.deepEqual(Engine.DIFFICULTY_PRESETS.medium, {
      id: "medium",
      rows: 16,
      cols: 16,
      mines: 40,
    });
    assert.deepEqual(Engine.DIFFICULTY_PRESETS.hard, {
      id: "hard",
      rows: 16,
      cols: 30,
      mines: 99,
    });
    assert.equal(Object.isFrozen(Engine.DIFFICULTY_PRESETS), true);
  });
});

describe("Engine - Escenario Canónico 3: validateConfig y createGame", () => {
  it("valida los casos del Escenario Canónico 3 y límites", () => {
    assert.deepEqual(Engine.validateConfig(9, 9, 10), { valid: true, error: null });
    assert.equal(Engine.validateConfig(4, 9, 5).valid, false);
    assert.equal(Engine.validateConfig(5, 5, 17).valid, false);
    assert.deepEqual(Engine.validateConfig(30, 40, 1191), { valid: true, error: null });

    assert.equal(Engine.validateConfig(31, 10, 10).valid, false);
    assert.equal(Engine.validateConfig(10, 4, 5).valid, false);
    assert.equal(Engine.validateConfig(10, 41, 10).valid, false);
    assert.equal(Engine.validateConfig(5, 5, 0).valid, false);
    assert.equal(Engine.validateConfig(5.5, 5, 5).valid, false);
    assert.equal(Engine.validateConfig("", 5, 5).valid, false);
  });

  it("createGame inicializa estado idle limpio y rechaza configs inválidas", () => {
    const game = Engine.createGame(Engine.DIFFICULTY_PRESETS.easy);
    assert.equal(game.difficultyId, "easy");
    assert.equal(game.rows, 9);
    assert.equal(game.cols, 9);
    assert.equal(game.mines, 10);
    assert.equal(game.status, "idle");
    assert.equal(game.minesPlaced, false);
    assert.equal(game.revealedCount, 0);
    assert.equal(game.flaggedCount, 0);
    assert.equal(game.explodedCell, null);
    assert.equal(game.board.length, 9);
    assert.equal(game.board[0].length, 9);
    assert.deepEqual(game.board[0][0], {
      row: 0,
      col: 0,
      hasMine: false,
      adjacentMines: 0,
      state: "hidden",
    });

    assert.throws(() => Engine.createGame({ rows: 4, cols: 9, mines: 5 }));
  });
});

describe("Engine - Colocación diferida de minas y zona segura 3x3", () => {
  it("respeta zona segura 3x3 y conteo de adyacencias en 100 corridas (esquina, borde, centro)", () => {
    const firstClicks = [
      [0, 0],
      [0, 4],
      [4, 4],
    ];
    for (let run = 0; run < 100; run++) {
      const [sr, sc] = firstClicks[run % firstClicks.length];
      const game = Engine.createGame({ rows: 9, cols: 9, mines: 20 });
      const rng = createSeededRng(1000 + run);
      Engine.placeMines(game, sr, sc, rng);

      assert.equal(game.minesPlaced, true);
      let mineCount = 0;
      for (let r = 0; r < game.rows; r++) {
        for (let c = 0; c < game.cols; c++) {
          const cell = game.board[r][c];
          if (Math.abs(r - sr) <= 1 && Math.abs(c - sc) <= 1) {
            assert.equal(cell.hasMine, false, `Mina encontrada en zona 3x3 (${r},${c})`);
          }
          if (cell.hasMine) mineCount++;
        }
      }
      assert.equal(mineCount, 20);
    }
  });

  it("simula 20 inicios en Difícil (16x30, 99 minas) sin derrota en primer clic", () => {
    for (let i = 0; i < 20; i++) {
      const game = Engine.createGame(Engine.DIFFICULTY_PRESETS.hard);
      const r0 = i % 16;
      const c0 = (i * 3) % 30;
      const res = Engine.revealCell(game, r0, c0, createSeededRng(500 + i));
      assert.notEqual(res.status, "lost");
      assert.equal(res.explodedCell, null);
      assert.equal(game.board[r0][c0].state, "revealed");
    }
  });
});

describe("Engine - Escenario Canónico 1: Primer clic seguro + BFS + Victoria", () => {
  it("calcula adyacencias exactas, expande BFS iterativo en 22 celdas y auto-marca las 3 minas", () => {
    const game = Engine.createGame({ difficultyId: "custom", rows: 5, cols: 5, mines: 3 });
    const fixtureMines = [
      [0, 4],
      [4, 0],
      [4, 4],
    ];

    const res = Engine.revealCell(game, 0, 0, fixtureMines);

    assert.equal(game.minesPlaced, true);
    for (const [r, c] of [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
    ]) {
      assert.equal(game.board[r][c].hasMine, false);
    }

    const expectedOnes = new Set([
      "0,3",
      "1,3",
      "1,4",
      "3,0",
      "3,1",
      "4,1",
      "3,3",
      "3,4",
      "4,3",
    ]);
    for (let r = 0; r < 5; r++) {
      for (let c = 0; c < 5; c++) {
        const cell = game.board[r][c];
        if (cell.hasMine) continue;
        const expected = expectedOnes.has(`${r},${c}`) ? 1 : 0;
        assert.equal(cell.adjacentMines, expected, `Adyacencia en (${r},${c})`);
      }
    }

    assert.equal(game.revealedCount, 22);
    assert.equal(res.status, "won");
    assert.equal(game.status, "won");
    assert.equal(game.flaggedCount, 3);
    for (const [mr, mc] of fixtureMines) {
      assert.equal(game.board[mr][mc].state, "flagged");
    }
  });

  it("pasa a playing cuando quedan celdas seguras sin revelar", () => {
    const game = Engine.createGame({ rows: 5, cols: 5, mines: 1 });
    Engine.placeMines(game, 0, 0, [[4, 4]]);
    game.status = "playing";
    const res = Engine.revealCell(game, 3, 3);
    assert.equal(res.status, "playing");
    assert.equal(game.revealedCount, 1);
  });

  it("soporta tablero máximo 30x40 con 1 mina sin stack overflow", () => {
    const game = Engine.createGame({ rows: 30, cols: 40, mines: 1 });
    const res = Engine.revealCell(game, 0, 0, [[29, 39]]);
    assert.equal(res.status, "won");
    assert.equal(game.revealedCount, 30 * 40 - 1);
    assert.equal(game.board[29][39].state, "flagged");
  });
});

describe("Engine - Escenario Canónico 2: Chording seguro y con bandera errónea", () => {
  it("Caso A: chording con bandera correcta revela vecinas seguras sin detonar", () => {
    const game = Engine.createGame({ rows: 5, cols: 5, mines: 1 });
    Engine.placeMines(game, 4, 4, [[0, 1]]);
    game.status = "playing";
    Engine.revealCell(game, 0, 0);
    assert.equal(game.board[0][0].adjacentMines, 1);

    Engine.toggleFlag(game, 0, 1);
    const res = Engine.chordCell(game, 0, 0);

    assert.equal(res.status, "playing");
    assert.equal(res.explodedCell, null);
    assert.equal(game.board[1][0].state, "revealed");
    assert.equal(game.board[1][1].state, "revealed");
  });

  it("Caso B: chording con bandera errónea detona la mina real y pasa a lost", () => {
    const game = Engine.createGame({ rows: 5, cols: 5, mines: 1 });
    Engine.placeMines(game, 4, 4, [[0, 1]]);
    game.status = "playing";
    Engine.revealCell(game, 0, 0);
    assert.equal(game.board[0][0].adjacentMines, 1);

    Engine.toggleFlag(game, 1, 0);
    const res = Engine.chordCell(game, 0, 0);

    assert.equal(res.status, "lost");
    assert.deepEqual(res.explodedCell, { row: 0, col: 1 });
    assert.equal(game.board[0][1].state, "revealed");
  });

  it("chording es no-op si las banderas vecinas no coinciden con adjacentMines", () => {
    const game = Engine.createGame({ rows: 5, cols: 5, mines: 2 });
    Engine.placeMines(game, 4, 4, [[0, 1], [1, 1]]);
    game.status = "playing";
    Engine.revealCell(game, 0, 0);
    assert.equal(game.board[0][0].adjacentMines, 2);

    Engine.toggleFlag(game, 0, 1); // solo 1 bandera, necesita 2
    const res = Engine.chordCell(game, 0, 0);
    assert.equal(res.changed.length, 0);
    assert.equal(res.status, "playing");
  });
});

describe("Engine - Banderas, contador negativo e idempotencia terminal", () => {
  it("toggleFlag alterna hidden <-> flagged, ignora reveladas y getRemainingMines permite negativos", () => {
    const game = Engine.createGame({ rows: 5, cols: 5, mines: 1 });
    Engine.placeMines(game, 0, 0, [[4, 4]]);
    game.status = "playing";
    Engine.revealCell(game, 3, 3);

    // No-op en revelada
    const revealedRes = Engine.toggleFlag(game, 3, 3);
    assert.equal(revealedRes.changed.length, 0);

    // Poner 2 banderas cuando solo hay 1 mina -> restante = -1
    Engine.toggleFlag(game, 4, 4);
    Engine.toggleFlag(game, 4, 3);
    assert.equal(game.flaggedCount, 2);
    assert.equal(Engine.getRemainingMines(game), -1);

    // revealCell sobre celda con bandera es no-op
    const blocked = Engine.revealCell(game, 4, 3);
    assert.equal(blocked.changed.length, 0);
    assert.equal(game.board[4][3].state, "flagged");

    // Quitar bandera
    Engine.toggleFlag(game, 4, 3);
    assert.equal(game.flaggedCount, 1);
    assert.equal(Engine.getRemainingMines(game), 0);
  });

  it("idempotencia en estados terminales won y lost", () => {
    const lostGame = Engine.createGame({ rows: 5, cols: 5, mines: 1 });
    Engine.placeMines(lostGame, 0, 0, [[4, 4]]);
    lostGame.status = "playing";
    Engine.revealCell(lostGame, 4, 4);
    assert.equal(lostGame.status, "lost");

    const r1 = Engine.revealCell(lostGame, 0, 1);
    const f1 = Engine.toggleFlag(lostGame, 0, 1);
    const c1 = Engine.chordCell(lostGame, 0, 0);
    assert.equal(r1.changed.length, 0);
    assert.equal(f1.changed.length, 0);
    assert.equal(c1.changed.length, 0);
    assert.equal(lostGame.status, "lost");
  });
});

describe("Simulación de usuario - Partida completa con cronómetro", () => {
  it("simula flujo completo: primer clic -> timer -> bandera -> chording -> victoria -> bloqueo", () => {
    let ticks = 0;
    let intervalFn = null;
    const timer = Timer.createTimer(
      (s) => {
        ticks = s;
      },
      {
        setInterval(fn) {
          intervalFn = fn;
          return 1;
        },
        clearInterval() {
          intervalFn = null;
        },
      }
    );

    const game = Engine.createGame({ rows: 5, cols: 5, mines: 2 });
    // Minas en (0,1) y (4,4). Primer clic en (2,2) -> no, (2,2) cubre (4,4)? No: |4-2|=2>1.
    // Pero (0,0) solo tiene 1 mina vecina (0,1), así que colocamos minas fuera de (2,2) y revelamos (0,0).
    Engine.placeMines(game, 2, 2, [[0, 1], [4, 4]]);
    const first = Engine.revealCell(game, 0, 0);
    assert.equal(first.status, "playing");
    timer.start();

    intervalFn();
    intervalFn();
    assert.equal(ticks, 2);

    // Usuario marca (0,1) y hace chord en (0,0)
    Engine.toggleFlag(game, 0, 1);
    assert.equal(Engine.getRemainingMines(game), 1);

    const chordRes = Engine.chordCell(game, 0, 0);
    assert.equal(chordRes.status, "playing");
    assert.equal(game.board[1][0].state, "revealed");
    assert.equal(game.board[1][1].state, "revealed");

    // Clic en (2,0) con 0 minas vecinas despeja por BFS el resto del tablero hasta ganar
    const winRes = Engine.revealCell(game, 2, 0);
    assert.equal(winRes.status, "won");
    const elapsed = timer.stop();
    assert.equal(elapsed, 2);
    assert.equal(game.board[4][4].state, "flagged");
    assert.equal(Engine.getRemainingMines(game), 0);

    // Clic posterior no muta estado
    const afterWin = Engine.toggleFlag(game, 0, 1);
    assert.equal(afterWin.changed.length, 0);
  });
});
