/**
 * Cronómetro desacoplado para Buscaminas Zero-Install.
 * Ticks cada 1000ms con tope en 999 segundos e inyección opcional de scheduler para pruebas.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.Buscaminas = root.Buscaminas || {};
    root.Buscaminas.Timer = api;
  }
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const MAX_SECONDS = 999;
  const TICK_INTERVAL_MS = 1000;

  const defaultScheduler = {
    setInterval: function (fn, ms) {
      return setInterval(fn, ms);
    },
    clearInterval: function (id) {
      return clearInterval(id);
    },
  };

  /**
   * Crea una instancia de cronómetro de partida.
   * @param {(seconds: number) => void} [onTick]
   * @param {{ setInterval: Function, clearInterval: Function }} [scheduler]
   */
  function createTimer(onTick, scheduler) {
    const notify = typeof onTick === "function" ? onTick : function () {};
    const sched = scheduler || defaultScheduler;
    let seconds = 0;
    let handle = null;

    function start() {
      if (handle !== null || seconds >= MAX_SECONDS) {
        return;
      }
      handle = sched.setInterval(function () {
        if (seconds < MAX_SECONDS) {
          seconds++;
          notify(seconds);
        }
        if (seconds >= MAX_SECONDS && handle !== null) {
          sched.clearInterval(handle);
          handle = null;
        }
      }, TICK_INTERVAL_MS);
    }

    function stop() {
      if (handle !== null) {
        sched.clearInterval(handle);
        handle = null;
      }
      return seconds;
    }

    function reset() {
      stop();
      seconds = 0;
      notify(0);
    }

    function getSeconds() {
      return seconds;
    }

    return {
      start,
      stop,
      reset,
      getSeconds,
    };
  }

  return {
    createTimer,
  };
});
