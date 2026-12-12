const { describe, it } = require("node:test");
const assert = require("node:assert/strict");

const Timer = require("../../js/timer.js");

function createMockScheduler() {
  let nextId = 1;
  const active = new Map();
  return {
    setInterval(fn, ms) {
      const id = nextId++;
      active.set(id, { fn, ms });
      return id;
    },
    clearInterval(id) {
      active.delete(id);
    },
    tick(times = 1) {
      for (let i = 0; i < times; i++) {
        for (const entry of Array.from(active.values())) {
          entry.fn();
        }
      }
    },
    activeCount() {
      return active.size;
    },
    getIntervals() {
      return Array.from(active.values()).map((e) => e.ms);
    },
  };
}

describe("Timer - Cronómetro desacoplado", () => {
  it("inicia en 0, incrementa cada 1000ms y notifica onTick", () => {
    const sched = createMockScheduler();
    const ticks = [];
    const timer = Timer.createTimer((s) => ticks.push(s), sched);

    assert.equal(timer.getSeconds(), 0);
    timer.start();
    assert.deepEqual(sched.getIntervals(), [1000]);

    sched.tick(3);
    assert.equal(timer.getSeconds(), 3);
    assert.deepEqual(ticks, [1, 2, 3]);
  });

  it("doble start() es idempotente y no registra múltiples intervalos", () => {
    const sched = createMockScheduler();
    const timer = Timer.createTimer(() => {}, sched);

    timer.start();
    timer.start();
    assert.equal(sched.activeCount(), 1);

    sched.tick(2);
    assert.equal(timer.getSeconds(), 2);
  });

  it("stop() detiene el intervalo y retorna segundos; reset() reinicia a 0", () => {
    const sched = createMockScheduler();
    const ticks = [];
    const timer = Timer.createTimer((s) => ticks.push(s), sched);

    timer.start();
    sched.tick(5);
    const stoppedAt = timer.stop();

    assert.equal(stoppedAt, 5);
    assert.equal(sched.activeCount(), 0);

    sched.tick(3);
    assert.equal(timer.getSeconds(), 5);

    timer.reset();
    assert.equal(timer.getSeconds(), 0);
    assert.equal(ticks[ticks.length - 1], 0);
  });

  it("aplica tope estricto en 999 segundos y limpia el intervalo", () => {
    const sched = createMockScheduler();
    const ticks = [];
    const timer = Timer.createTimer((s) => ticks.push(s), sched);

    timer.start();
    sched.tick(1005);

    assert.equal(timer.getSeconds(), 999);
    assert.equal(ticks[ticks.length - 1], 999);
    assert.equal(ticks.length, 999);
    assert.equal(sched.activeCount(), 0);

    // start() cuando ya está en 999 no hace nada
    timer.start();
    assert.equal(sched.activeCount(), 0);
  });
});
