import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const ROOT = path.resolve(import.meta.dirname, '..');
const DOOM_HTML = path.join(ROOT, 'doom.html');

function createMockCanvasEnvironment() {
  let lastImageData = null;

  const makeImageData = (w, h) => ({
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
  });

  const ctx2d = {
    fillStyle: '#000000',
    strokeStyle: '#000000',
    font: '10px monospace',
    textAlign: 'left',
    textBaseline: 'top',
    globalAlpha: 1,
    lineWidth: 1,
    createImageData: (w, h) => makeImageData(w, h),
    putImageData: (imgData) => {
      lastImageData = imgData;
    },
    fillRect: () => {},
    strokeRect: () => {},
    clearRect: () => {},
    fillText: () => {},
    strokeText: () => {},
    measureText: (txt) => ({ width: String(txt || '').length * 6 }),
    beginPath: () => {},
    closePath: () => {},
    moveTo: () => {},
    lineTo: () => {},
    arc: () => {},
    fill: () => {},
    stroke: () => {},
    save: () => {},
    restore: () => {},
    translate: () => {},
    rotate: () => {},
    scale: () => {},
  };

  const canvas = {
    width: 480,
    height: 300,
    style: {},
    getContext: (type) => (type === '2d' ? ctx2d : null),
    addEventListener: () => {},
    removeEventListener: () => {},
    requestPointerLock: () => Promise.resolve(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 480, height: 300 }),
  };

  const docListeners = {};
  const winListeners = {};

  const document = {
    getElementById: () => canvas,
    querySelector: () => canvas,
    createElement: (tag) => (tag === 'canvas' ? { ...canvas } : { style: {}, addEventListener: () => {} }),
    addEventListener: (ev, cb) => {
      docListeners[ev] = docListeners[ev] || [];
      docListeners[ev].push(cb);
    },
    removeEventListener: () => {},
    pointerLockElement: null,
    body: { appendChild: () => {}, style: {} },
  };

  const window = {
    addEventListener: (ev, cb) => {
      winListeners[ev] = winListeners[ev] || [];
      winListeners[ev].push(cb);
    },
    removeEventListener: () => {},
    innerWidth: 1280,
    innerHeight: 800,
    devicePixelRatio: 1,
  };

  const sandbox = {
    console,
    Math,
    Date,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Uint8Array,
    Uint8ClampedArray,
    Uint32Array,
    Int32Array,
    Float32Array,
    Float64Array,
    Promise,
    Error,
    TypeError,
    RangeError,
    JSON,
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: () => {},
    performance: { now: () => Date.now() },
    document,
    window,
    ImageData: function ImageData(w, h) {
      return makeImageData(w, h);
    },
  };
  sandbox.globalThis = sandbox;
  sandbox.self = sandbox;

  return {
    sandbox,
    canvas,
    getLastImageData: () => lastImageData,
  };
}

function testAutonomy(html) {
  assert.ok(!/https?:\/\//i.test(html), 'doom.html must not contain http:// or https:// URLs');
  assert.ok(!/<script[^>]+src\s*=/i.test(html), 'doom.html must not contain external <script src=...>');
  assert.ok(!/<link\b/i.test(html), 'doom.html must not contain <link> tags');
}

function extractInlineScripts(html) {
  const scripts = [];
  const re = /<script\b[^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = re.exec(html)) !== null) {
    if (match[1] && match[1].trim().length > 0) {
      scripts.push(match[1]);
    }
  }
  return scripts;
}

function testAssetsAndAudio(DOOM) {
  DOOM.Assets.init();

  for (let t = 1; t <= 7; t++) {
    const tex = DOOM.Assets.textures[t];
    assert.ok(tex instanceof Uint32Array, `Texture ${t} must be a Uint32Array`);
    assert.equal(tex.length, 64 * 64, `Texture ${t} must be 64x64`);
    assert.ok(tex.some((px) => px !== 0), `Texture ${t} must have non-zero pixels`);
  }

  const expectedSprites = [
    'zombie_idle', 'zombie_attack', 'zombie_hurt', 'zombie_dead',
    'imp_idle', 'imp_attack', 'imp_hurt', 'imp_dead',
    'baron_idle', 'baron_attack', 'baron_hurt', 'baron_dead',
    'item_medkit', 'item_armor', 'item_shells', 'item_cells',
    'item_shotgun', 'item_plasma', 'item_key_yellow', 'item_key_red',
    'proj_fireball', 'proj_hellball', 'proj_plasma',
  ];
  for (const name of expectedSprites) {
    const sp = DOOM.Assets.sprites[name];
    assert.ok(sp instanceof Uint32Array, `Sprite ${name} must be a Uint32Array`);
    assert.equal(sp.length, 64 * 64, `Sprite ${name} must be 64x64`);
    assert.ok(sp.some((px) => px !== 0), `Sprite ${name} must have non-zero pixels`);
  }

  for (const wName of ['pistol', 'shotgun', 'plasma']) {
    const w = DOOM.Assets.weapons[wName];
    assert.ok(w, `Weapon ${wName} must exist in DOOM.Assets.weapons`);
    for (const pose of ['idle', 'fire']) {
      const frame = w[pose];
      assert.ok(frame && frame.data instanceof Uint32Array, `Weapon ${wName}.${pose}.data must be Uint32Array`);
      assert.ok(frame.width > 0 && frame.height > 0, `Weapon ${wName}.${pose} must have positive dimensions`);
      assert.equal(frame.data.length, frame.width * frame.height, `Weapon ${wName}.${pose} data length mismatch`);
      assert.ok(frame.data.some((px) => px !== 0), `Weapon ${wName}.${pose} must have non-zero pixels`);
    }
  }

  for (const faceName of ['healthy', 'bruised', 'hurt', 'critical', 'pain', 'grin']) {
    const face = DOOM.Assets.faces[faceName];
    assert.ok(face && face.data instanceof Uint32Array, `Face ${faceName}.data must be Uint32Array`);
    assert.ok(face.width > 0 && face.height > 0, `Face ${faceName} must have positive dimensions`);
    assert.equal(face.data.length, face.width * face.height, `Face ${faceName} data length mismatch`);
    assert.ok(face.data.some((px) => px !== 0), `Face ${faceName} must have non-zero pixels`);
  }

  assert.doesNotThrow(() => DOOM.AudioFX.play('pistol'), 'AudioFX.play("pistol") must not throw');
}

function testMapIntegrity(DOOM) {
  const CELL = DOOM.Config.CELL;
  assert.ok(Array.isArray(DOOM.Levels) && DOOM.Levels.length === 3, 'DOOM.Levels must have 3 levels');

  DOOM.Levels.forEach((lvl, idx) => {
    const grid = lvl.grid;
    assert.ok(Array.isArray(grid) && grid.length >= 14, `Level ${idx} grid height must be >= 14`);
    const height = grid.length;
    const width = grid[0].length;
    assert.ok(width >= 14, `Level ${idx} grid width must be >= 14`);

    for (let y = 0; y < height; y++) {
      assert.equal(grid[y].length, width, `Level ${idx} row ${y} must have width ${width}`);
      for (let x = 0; x < width; x++) {
        if (y === 0 || y === height - 1 || x === 0 || x === width - 1) {
          const c = grid[y][x];
          assert.ok(c >= 1 && c <= 3, `Level ${idx} border (${x},${y}) must be wall 1..3, got ${c}`);
        }
      }
    }

    const sx = Math.floor(lvl.spawn.x);
    const sy = Math.floor(lvl.spawn.y);
    assert.equal(grid[sy][sx], CELL.EMPTY, `Level ${idx} spawn (${sx},${sy}) must be in EMPTY cell`);

    for (const e of lvl.enemies) {
      const ex = Math.floor(e.x);
      const ey = Math.floor(e.y);
      assert.equal(grid[ey][ex], CELL.EMPTY, `Level ${idx} enemy ${e.type} at (${ex},${ey}) must be in EMPTY cell`);
    }

    for (const it of lvl.items) {
      const ix = Math.floor(it.x);
      const iy = Math.floor(it.y);
      assert.equal(grid[iy][ix], CELL.EMPTY, `Level ${idx} item ${it.type} at (${ix},${iy}) must be in EMPTY cell`);
    }

    // Iterative BFS with key collection
    let hasYellow = false;
    let hasRed = false;
    let reachable = new Set();
    let exitReachable = false;

    let changed = true;
    while (changed) {
      changed = false;
      reachable = new Set();
      const queue = [[sx, sy]];
      reachable.add(`${sx},${sy}`);

      while (queue.length > 0) {
        const [cx, cy] = queue.shift();
        for (const it of lvl.items) {
          if (Math.floor(it.x) === cx && Math.floor(it.y) === cy) {
            if (it.type === 'key_yellow' && !hasYellow) {
              hasYellow = true;
              changed = true;
            }
            if (it.type === 'key_red' && !hasRed) {
              hasRed = true;
              changed = true;
            }
          }
        }

        const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
        for (const [dx, dy] of dirs) {
          const nx = cx + dx;
          const ny = cy + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const key = `${nx},${ny}`;
          if (reachable.has(key)) continue;

          const cell = grid[ny][nx];
          if (cell === CELL.EXIT) {
            exitReachable = true;
            continue;
          }
          const passable =
            cell === CELL.EMPTY ||
            cell === CELL.DOOR ||
            (cell === CELL.DOOR_YELLOW && hasYellow) ||
            (cell === CELL.DOOR_RED && hasRed);
          if (passable) {
            reachable.add(key);
            queue.push([nx, ny]);
          }
        }
      }
    }

    assert.ok(exitReachable, `Level ${idx} (${lvl.id}) EXIT (7) must be reachable from spawn`);

    if (idx === 1) {
      const yKey = lvl.items.find((i) => i.type === 'key_yellow');
      assert.ok(yKey, 'E1M2 must have key_yellow');
      assert.ok(
        reachable.has(`${Math.floor(yKey.x)},${Math.floor(yKey.y)}`),
        'E1M2 key_yellow must be reachable'
      );
      const sg = lvl.items.find((i) => i.type === 'shotgun');
      assert.ok(sg, 'E1M2 must have shotgun pickup');
      assert.ok(
        reachable.has(`${Math.floor(sg.x)},${Math.floor(sg.y)}`),
        'E1M2 shotgun must be reachable'
      );
    }

    if (idx === 2) {
      const rKey = lvl.items.find((i) => i.type === 'key_red');
      assert.ok(rKey, 'E1M3 must have key_red');
      assert.ok(
        reachable.has(`${Math.floor(rKey.x)},${Math.floor(rKey.y)}`),
        'E1M3 key_red must be reachable'
      );
      const pl = lvl.items.find((i) => i.type === 'plasma');
      assert.ok(pl, 'E1M3 must have plasma pickup');
      assert.ok(
        reachable.has(`${Math.floor(pl.x)},${Math.floor(pl.y)}`),
        'E1M3 plasma must be reachable'
      );
    }
  });
}

function findCell(grid, targetCell) {
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[y].length; x++) {
      if (grid[y][x] === targetCell) return { x, y };
    }
  }
  return null;
}

function findAdjacentEmpty(grid, cx, cy) {
  const dirs = [
    [0, 1],
    [0, -1],
    [1, 0],
    [-1, 0],
  ];
  for (const [dx, dy] of dirs) {
    const nx = cx + dx;
    const ny = cy + dy;
    if (ny >= 0 && ny < grid.length && nx >= 0 && nx < grid[0].length && grid[ny][nx] === 0) {
      return { x: nx + 0.5, y: ny + 0.5, angle: Math.atan2(cy + 0.5 - (ny + 0.5), cx + 0.5 - (nx + 0.5)) };
    }
  }
  return null;
}

function testGameplaySimulation(DOOM, canvas, getLastImageData) {
  const CELL = DOOM.Config.CELL;

  // Load all 3 levels
  const states = [0, 1, 2].map((i) => DOOM.World.createLevelState(i));
  assert.equal(states.length, 3);

  // Movement, turning, and sliding collision on E1M1
  const s1 = DOOM.World.createLevelState(0);
  const startAngle = s1.player.angle;
  DOOM.World.update(s1, { turnRight: true }, 0.05);
  assert.notEqual(s1.player.angle, startAngle, 'Player should turn when turnRight is true');

  const preMoveX = s1.player.x;
  const preMoveY = s1.player.y;
  DOOM.World.update(s1, { forward: true, strafeRight: true }, 0.05);
  assert.ok(s1.player.x !== preMoveX || s1.player.y !== preMoveY, 'Player should move when forward/strafe is true');

  // Walk into a wall repeatedly and verify player never enters a solid cell
  for (let i = 0; i < 100; i++) {
    DOOM.World.update(s1, { forward: true, run: true }, 0.05);
    const gx = Math.floor(s1.player.x);
    const gy = Math.floor(s1.player.y);
    assert.equal(s1.grid[gy][gx], CELL.EMPTY, 'Sliding collision must prevent entering wall cells');
  }

  // Weapon firing: pistol, shotgun, plasma + auto-switch on out-of-ammo
  const combatState = DOOM.World.createLevelState(0);
  const enemy1 = combatState.enemies[0];
  assert.ok(enemy1, 'E1M1 must have at least one enemy');
  // Place player 1.5 units away from enemy1 in an empty cell or directly facing
  // First clear any nearby walls? Better: test from enemy's own cell (which is EMPTY) offset by 0.2
  combatState.player.x = enemy1.x - 0.35;
  combatState.player.y = enemy1.y;
  // Ensure player position is in EMPTY cell
  if (combatState.grid[Math.floor(combatState.player.y)][Math.floor(combatState.player.x)] !== CELL.EMPTY) {
    combatState.player.x = enemy1.x + 0.35;
  }
  combatState.player.angle = Math.atan2(enemy1.y - combatState.player.y, enemy1.x - combatState.player.x);

  const initHp = enemy1.hp;
  DOOM.World.fireWeapon(combatState);
  assert.ok(enemy1.hp < initHp, 'Pistol fire must decrease enemy HP');

  // Finish off enemy1 with pistol
  for (let i = 0; i < 15 && enemy1.alive !== false && enemy1.hp > 0; i++) {
    combatState.player.weaponCooldown = 0;
    DOOM.World.fireWeapon(combatState);
    DOOM.World.update(combatState, {}, 0.05);
  }
  assert.ok(combatState.player.kills >= 1, 'Killing enemy with pistol must increment kills');

  // Shotgun test & out-of-ammo auto-switch
  const enemy2 = combatState.enemies[1];
  assert.ok(enemy2, 'E1M1 must have a second enemy');
  combatState.player.x = enemy2.x - 0.35;
  combatState.player.y = enemy2.y;
  if (combatState.grid[Math.floor(combatState.player.y)][Math.floor(combatState.player.x)] !== CELL.EMPTY) {
    combatState.player.x = enemy2.x + 0.35;
  }
  combatState.player.angle = Math.atan2(enemy2.y - combatState.player.y, enemy2.x - combatState.player.x);
  combatState.player.weapons.shotgun = true;
  combatState.player.ammo.shells = 1;
  DOOM.World.switchWeapon(combatState, 'shotgun');
  assert.equal(combatState.player.currentWeapon, 'shotgun');
  combatState.player.weaponCooldown = 0;
  const e2HpBeforeShotgun = enemy2.hp;
  DOOM.World.fireWeapon(combatState);
  assert.ok(enemy2.hp < e2HpBeforeShotgun, 'Shotgun fire must decrease enemy HP');
  assert.equal(combatState.player.ammo.shells, 0, 'Shotgun must consume 1 shell');

  combatState.player.weaponCooldown = 0;
  DOOM.World.fireWeapon(combatState);
  assert.equal(combatState.player.currentWeapon, 'pistol', 'Firing shotgun with 0 shells must auto-switch to pistol');

  // Plasma test & out-of-ammo auto-switch
  const enemy3 = combatState.enemies[2];
  assert.ok(enemy3, 'E1M1 must have a third enemy');
  const plasmaOffsets = [-0.8, 0.8, -0.4, 0.4];
  let placedForPlasma = false;
  for (const off of plasmaOffsets) {
    const px = enemy3.x + off;
    const py = enemy3.y;
    if (combatState.grid[Math.floor(py)][Math.floor(px)] === CELL.EMPTY) {
      combatState.player.x = px;
      combatState.player.y = py;
      placedForPlasma = true;
      break;
    }
  }
  assert.ok(placedForPlasma, 'Must find EMPTY position near enemy3 for plasma test');
  combatState.player.angle = Math.atan2(enemy3.y - combatState.player.y, enemy3.x - combatState.player.x);
  combatState.player.weapons.plasma = true;
  combatState.player.ammo.cells = 1;
  DOOM.World.switchWeapon(combatState, 'plasma');
  assert.equal(combatState.player.currentWeapon, 'plasma');
  combatState.player.weaponCooldown = 0;
  const e3HpBeforePlasma = enemy3.hp;
  DOOM.World.fireWeapon(combatState);
  assert.equal(combatState.player.ammo.cells, 0, 'Plasma must consume 1 cell');
  for (let i = 0; i < 40 && enemy3.hp === e3HpBeforePlasma; i++) {
    DOOM.World.update(combatState, {}, 0.016);
  }
  assert.ok(enemy3.hp < e3HpBeforePlasma, 'Plasma projectile must hit enemy and decrease HP');

  combatState.player.weaponCooldown = 0;
  DOOM.World.fireWeapon(combatState);
  assert.equal(combatState.player.currentWeapon, 'pistol', 'Firing plasma with 0 cells must auto-switch to pistol');

  // Locked door interaction (E1M2 DOOR_YELLOW)
  const s2 = DOOM.World.createLevelState(1);
  const yDoorPos = findCell(s2.grid, CELL.DOOR_YELLOW);
  assert.ok(yDoorPos, 'E1M2 must have a DOOR_YELLOW');
  const yAdj = findAdjacentEmpty(s2.grid, yDoorPos.x, yDoorPos.y);
  assert.ok(yAdj, 'DOOR_YELLOW must have an adjacent EMPTY cell');
  s2.player.x = yAdj.x;
  s2.player.y = yAdj.y;
  s2.player.angle = yAdj.angle;
  s2.player.keys.yellow = false;
  DOOM.World.tryInteract(s2);
  const yDoor = s2.doors[`${yDoorPos.x},${yDoorPos.y}`];
  assert.equal(yDoor.state, 'closed', 'DOOR_YELLOW must stay closed without yellow key');

  s2.player.keys.yellow = true;
  DOOM.World.tryInteract(s2);
  assert.notEqual(yDoor.state, 'closed', 'DOOR_YELLOW must open with yellow key');

  // Locked door interaction (E1M3 DOOR_RED)
  const s3 = DOOM.World.createLevelState(2);
  const rDoorPos = findCell(s3.grid, CELL.DOOR_RED);
  assert.ok(rDoorPos, 'E1M3 must have a DOOR_RED');
  const rAdj = findAdjacentEmpty(s3.grid, rDoorPos.x, rDoorPos.y);
  assert.ok(rAdj, 'DOOR_RED must have an adjacent EMPTY cell');
  s3.player.x = rAdj.x;
  s3.player.y = rAdj.y;
  s3.player.angle = rAdj.angle;
  s3.player.keys.red = false;
  DOOM.World.tryInteract(s3);
  const rDoor = s3.doors[`${rDoorPos.x},${rDoorPos.y}`];
  assert.equal(rDoor.state, 'closed', 'DOOR_RED must stay closed without red key');

  s3.player.keys.red = true;
  DOOM.World.tryInteract(s3);
  assert.notEqual(rDoor.state, 'closed', 'DOOR_RED must open with red key');

  // EXIT interaction
  const exitPos = findCell(s1.grid, CELL.EXIT);
  assert.ok(exitPos, 'E1M1 must have an EXIT cell');
  const exitAdj = findAdjacentEmpty(s1.grid, exitPos.x, exitPos.y);
  assert.ok(exitAdj, 'EXIT must have an adjacent EMPTY cell');
  s1.player.x = exitAdj.x;
  s1.player.y = exitAdj.y;
  s1.player.angle = exitAdj.angle;
  DOOM.World.tryInteract(s1);
  assert.equal(s1.levelCleared, true, 'Interacting with EXIT must set levelCleared = true');

  // Renderer test
  DOOM.Renderer.init(canvas);
  DOOM.Renderer.render(s1, 'PLAYING', true);
  const img = getLastImageData();
  assert.ok(img && img.width === 480 && img.height === 300, 'Renderer must output 480x300 ImageData');

  let viewNonZero = false;
  for (let y = 0; y < 256 && !viewNonZero; y++) {
    for (let x = 0; x < 480; x++) {
      const i = (y * 480 + x) * 4;
      if (img.data[i] || img.data[i + 1] || img.data[i + 2]) {
        viewNonZero = true;
        break;
      }
    }
  }
  assert.ok(viewNonZero, 'Renderer must write non-zero pixels in 3D view (y < 256)');

  let hudNonZero = false;
  for (let y = 256; y < 300 && !hudNonZero; y++) {
    for (let x = 0; x < 480; x++) {
      const i = (y * 480 + x) * 4;
      if (img.data[i] || img.data[i + 1] || img.data[i + 2]) {
        hudNonZero = true;
        break;
      }
    }
  }
  assert.ok(hudNonZero, 'Renderer must write non-zero pixels in HUD (y >= 256)');

  for (const mode of ['TITLE', 'PAUSED', 'LEVEL_CLEAR', 'GAME_OVER', 'VICTORY']) {
    assert.doesNotThrow(() => DOOM.Renderer.render(s1, mode, true), `Renderer.render("${mode}") must not throw`);
  }
}

function main() {
  assert.ok(fs.existsSync(DOOM_HTML), `doom.html not found at ${DOOM_HTML}`);
  const html = fs.readFileSync(DOOM_HTML, 'utf8');

  console.log('1. Checking autonomy...');
  testAutonomy(html);

  console.log('2. Booting inline script in vm sandbox...');
  const scripts = extractInlineScripts(html);
  assert.ok(scripts.length > 0, 'doom.html must contain at least one inline <script>');
  const env = createMockCanvasEnvironment();
  vm.createContext(env.sandbox);
  for (const code of scripts) {
    vm.runInContext(code, env.sandbox);
  }
  const DOOM = env.sandbox.DOOM;
  assert.ok(DOOM && DOOM.Config && DOOM.Assets && DOOM.AudioFX && DOOM.Levels && DOOM.World && DOOM.AI && DOOM.Renderer, 'DOOM modules must be initialized');

  console.log('3. Testing Assets & Audio...');
  testAssetsAndAudio(DOOM);

  console.log('4. Testing Map Integrity (all 3 levels)...');
  testMapIntegrity(DOOM);

  console.log('5. Testing Gameplay Simulation & Renderer...');
  testGameplaySimulation(DOOM, env.canvas, env.getLastImageData);

  console.log('ALL VERIFICATION CHECKS PASSED!');
}

main();
