const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "../..");

test("Módulos UMD (engine, timer, storage, uiController) cargan en Node.js", () => {
  const Engine = require(path.join(ROOT, "js/engine.js"));
  const Timer = require(path.join(ROOT, "js/timer.js"));
  const Storage = require(path.join(ROOT, "js/storage.js"));
  const UI = require(path.join(ROOT, "js/uiController.js"));

  assert.equal(typeof Engine, "object");
  assert.equal(typeof Engine.createGame, "function");
  assert.equal(typeof Timer, "object");
  assert.equal(typeof Timer.createTimer, "function");
  assert.equal(typeof Storage, "object");
  assert.equal(typeof Storage.createStorage, "function");
  assert.equal(typeof UI, "object");
  assert.equal(typeof UI.formatThreeDigits, "function");
  assert.equal(typeof UI.formatRecordTime, "function");
});

test("index.html cumple reglas zero-install (sin type=module, sin URLs externas, orden defer exacto)", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");

  assert.equal(/type\s*=\s*["']module["']/i.test(html), false, "No debe usar type='module'");
  assert.equal(/https?:\/\//i.test(html), false, "No debe contener URLs externas http/https");
  assert.equal(/fetch\s*\(/i.test(html), false, "No debe usar fetch()");

  const scriptOrder = [
    "js/storage.js",
    "js/timer.js",
    "js/engine.js",
    "js/uiController.js"
  ];
  let lastIndex = -1;
  for (const src of scriptOrder) {
    const pattern = new RegExp(`<script\\s+defer\\s+src=["']${src.replace(".", "\\.")}["']\\s*>`, "i");
    const match = pattern.exec(html);
    assert.ok(match, `Debe cargar <script defer src="${src}">`);
    assert.ok(match.index > lastIndex, `Orden incorrecto para ${src}`);
    lastIndex = match.index;
  }
});

test("css/styles.css define tokens de tema dark/light y clases de estado de celda", () => {
  const css = fs.readFileSync(path.join(ROOT, "css/styles.css"), "utf8");
  const requiredTokens = [
    '[data-theme="dark"]',
    '[data-theme="light"]',
    ".cell--hidden",
    ".cell--revealed",
    ".cell--flagged",
    ".cell--mine",
    ".cell--mine-hit",
    ".cell--flag-wrong",
    "prefers-reduced-motion"
  ];

  for (const token of requiredTokens) {
    assert.ok(css.includes(token), `Falta selector/regla en styles.css: ${token}`);
  }
});

test("Helpers puros de uiController formatean contadores, récords y tema", () => {
  const UI = require(path.join(ROOT, "js/uiController.js"));

  assert.equal(UI.formatThreeDigits(0), "000");
  assert.equal(UI.formatThreeDigits(9), "009");
  assert.equal(UI.formatThreeDigits(123), "123");
  assert.equal(UI.formatThreeDigits(1500), "999");
  assert.equal(UI.formatThreeDigits(-1), "-01");
  assert.equal(UI.formatThreeDigits(-99), "-99");
  assert.equal(UI.formatThreeDigits(-150), "-99");

  assert.equal(UI.formatRecordTime(null), "--");
  assert.equal(UI.formatRecordTime({ bestTimeSec: 24 }), "024s");

  assert.equal(UI.resolveTheme("light", true), "light");
  assert.equal(UI.resolveTheme(null, false), "light");
  assert.equal(UI.resolveTheme(null, true), "dark");
});
