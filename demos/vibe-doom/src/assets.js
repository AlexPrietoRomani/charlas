(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  function abgr(r, g, b, a) {
    if (a === undefined) a = 255;
    return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function shade(r, g, b, delta) {
    return abgr(clamp(r + delta, 0, 255), clamp(g + delta, 0, 255), clamp(b + delta, 0, 255));
  }

  function hash(x, y, seed) {
    let n = (x * 374761393 + y * 668265263 + (seed || 0) * 1442695041) | 0;
    n = (n ^ (n >>> 13)) * 1274126177;
    return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
  }

  function pset(buf, w, h, x, y, col) {
    const ix = x | 0;
    const iy = y | 0;
    if (ix >= 0 && ix < w && iy >= 0 && iy < h) {
      buf[iy * w + ix] = col;
    }
  }

  function fillRect(buf, w, h, x, y, rw, rh, col) {
    const x0 = Math.max(0, x | 0);
    const y0 = Math.max(0, y | 0);
    const x1 = Math.min(w, (x + rw) | 0);
    const y1 = Math.min(h, (y + rh) | 0);
    for (let yy = y0; yy < y1; yy++) {
      const row = yy * w;
      for (let xx = x0; xx < x1; xx++) {
        buf[row + xx] = col;
      }
    }
  }

  function strokeRect(buf, w, h, x, y, rw, rh, col) {
    fillRect(buf, w, h, x, y, rw, 1, col);
    fillRect(buf, w, h, x, y + rh - 1, rw, 1, col);
    fillRect(buf, w, h, x, y, 1, rh, col);
    fillRect(buf, w, h, x + rw - 1, y, 1, rh, col);
  }

  function fillEllipse(buf, w, h, cx, cy, rx, ry, col) {
    const x0 = Math.max(0, Math.floor(cx - rx));
    const x1 = Math.min(w - 1, Math.ceil(cx + rx));
    const y0 = Math.max(0, Math.floor(cy - ry));
    const y1 = Math.min(h - 1, Math.ceil(cy + ry));
    const rx2 = rx * rx || 1;
    const ry2 = ry * ry || 1;
    for (let y = y0; y <= y1; y++) {
      const dy = y - cy;
      const dy2 = (dy * dy) / ry2;
      for (let x = x0; x <= x1; x++) {
        const dx = x - cx;
        if ((dx * dx) / rx2 + dy2 <= 1.0) {
          buf[y * w + x] = col;
        }
      }
    }
  }

  function fillCircle(buf, w, h, cx, cy, r, col) {
    fillEllipse(buf, w, h, cx, cy, r, r, col);
  }

  function drawLine(buf, w, h, x0, y0, x1, y1, col) {
    let ix0 = x0 | 0;
    let iy0 = y0 | 0;
    const ix1 = x1 | 0;
    const iy1 = y1 | 0;
    const dx = Math.abs(ix1 - ix0);
    const dy = -Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx + dy;
    while (true) {
      pset(buf, w, h, ix0, iy0, col);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        ix0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  function addOutline(buf, w, h, col) {
    const copy = new Uint32Array(buf);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        if (copy[y * w + x] !== 0) continue;
        if (
          (x > 0 && copy[y * w + x - 1] !== 0) ||
          (x < w - 1 && copy[y * w + x + 1] !== 0) ||
          (y > 0 && copy[(y - 1) * w + x] !== 0) ||
          (y < h - 1 && copy[(y + 1) * w + x] !== 0)
        ) {
          buf[y * w + x] = col;
        }
      }
    }
  }

  function makeHurtVariant(src) {
    const out = new Uint32Array(src.length);
    for (let i = 0; i < src.length; i++) {
      const c = src[i];
      if (c === 0) continue;
      const r = c & 255;
      const g = (c >> 8) & 255;
      const b = (c >> 16) & 255;
      out[i] = abgr(clamp(r + 140, 0, 255), clamp((g >> 1) + 45, 0, 255), clamp((b >> 1) + 45, 0, 255), 255);
    }
    return out;
  }

  const GLYPHS = {
    E: [7, 4, 6, 4, 7],
    X: [5, 5, 2, 5, 5],
    I: [7, 2, 2, 2, 7],
    T: [7, 2, 2, 2, 2],
    U: [5, 5, 5, 5, 7],
    A: [2, 5, 7, 5, 5],
    C: [7, 4, 4, 4, 7],
  };

  function drawText3x5(buf, w, h, x, y, text, col, scale) {
    const s = scale || 1;
    let cx = x;
    for (let i = 0; i < text.length; i++) {
      const g = GLYPHS[text[i]];
      if (g) {
        for (let row = 0; row < 5; row++) {
          for (let bit = 0; bit < 3; bit++) {
            if (g[row] & (4 >> bit)) {
              fillRect(buf, w, h, cx + bit * s, y + row * s, s, s, col);
            }
          }
        }
      }
      cx += 4 * s;
    }
  }

  // --- WALL TEXTURES (64x64) ---
  function buildMetalWall() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = Math.floor((hash(x, y, 1) - 0.5) * 14);
        const vert = Math.sin(x * 0.25) * 3;
        buf[y * S + x] = shade(82, 90, 100, n + vert);
      }
    }
    // Panel borders
    strokeRect(buf, S, S, 0, 0, 32, 32, abgr(42, 46, 52));
    strokeRect(buf, S, S, 32, 0, 32, 32, abgr(42, 46, 52));
    strokeRect(buf, S, S, 0, 32, 64, 32, abgr(42, 46, 52));
    fillRect(buf, S, S, 1, 1, 30, 1, abgr(122, 132, 144));
    fillRect(buf, S, S, 33, 1, 30, 1, abgr(122, 132, 144));
    fillRect(buf, S, S, 1, 33, 62, 1, abgr(122, 132, 144));
    // Rivets
    const rivets = [
      [3, 3], [28, 3], [3, 28], [28, 28],
      [35, 3], [60, 3], [35, 28], [60, 28],
      [3, 35], [60, 35], [3, 60], [60, 60],
    ];
    for (let i = 0; i < rivets.length; i++) {
      const rx = rivets[i][0];
      const ry = rivets[i][1];
      fillRect(buf, S, S, rx, ry, 2, 2, abgr(150, 160, 172));
      pset(buf, S, S, rx + 1, ry + 1, abgr(48, 52, 58));
    }
    // Tech vents & UAC stamp
    for (let vy = 42; vy < 56; vy += 3) {
      fillRect(buf, S, S, 10, vy, 20, 2, abgr(32, 36, 42));
    }
    drawText3x5(buf, S, S, 38, 44, 'UAC', abgr(150, 165, 180), 1);
    return buf;
  }

  function buildStoneWall() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    for (let y = 0; y < S; y++) {
      const rowBlock = Math.floor(y / 16);
      const offset = (rowBlock % 2) * 16;
      for (let x = 0; x < S; x++) {
        const isMortarY = y % 16 === 0;
        const isMortarX = (x + offset) % 32 === 0;
        if (isMortarY || isMortarX) {
          buf[y * S + x] = abgr(44, 44, 40);
        } else {
          const n = Math.floor((hash(x, y, 2) - 0.5) * 26);
          const blockTint = Math.floor((hash(Math.floor((x + offset) / 32), rowBlock, 9) - 0.5) * 18);
          const moss = hash(x >> 1, y >> 1, 21) > 0.86 && y > 40 ? 12 : 0;
          buf[y * S + x] = abgr(
            clamp(96 + n + blockTint - moss, 25, 160),
            clamp(94 + n + blockTint + moss, 25, 160),
            clamp(86 + n + blockTint - moss, 25, 150)
          );
        }
      }
    }
    // Subtle cracks
    drawLine(buf, S, S, 12, 19, 18, 28, abgr(52, 50, 46));
    drawLine(buf, S, S, 44, 36, 51, 45, abgr(52, 50, 46));
    return buf;
  }

  function buildHellWall() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    for (let y = 0; y < S; y++) {
      const rowBlock = Math.floor(y / 12);
      const offset = (rowBlock % 2) * 10;
      for (let x = 0; x < S; x++) {
        const isMortar = y % 12 === 0 || (x + offset) % 20 === 0;
        if (isMortar) {
          buf[y * S + x] = abgr(28, 10, 10);
        } else {
          const n = Math.floor((hash(x, y, 3) - 0.5) * 24);
          const b = Math.floor((hash(Math.floor((x + offset) / 20), rowBlock, 14) - 0.5) * 20);
          buf[y * S + x] = abgr(
            clamp(112 + n + b, 45, 180),
            clamp(34 + (n >> 1), 12, 75),
            clamp(28 + (n >> 1), 10, 65)
          );
        }
      }
    }
    // Blood streaks
    const streaks = [14, 29, 48];
    for (let i = 0; i < streaks.length; i++) {
      const sx = streaks[i];
      const len = 16 + i * 7;
      for (let y = 6; y < 6 + len; y++) {
        pset(buf, S, S, sx, y, abgr(165, 16, 16));
        if (y % 3 === 0) pset(buf, S, S, sx + 1, y, abgr(120, 12, 12));
      }
    }
    return buf;
  }

  function buildDoorTexture(stripeColor) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const n = Math.floor((hash(x, y, 4) - 0.5) * 12);
        buf[y * S + x] = shade(72, 78, 86, n);
      }
    }
    // Outer frame
    strokeRect(buf, S, S, 0, 0, 64, 64, abgr(30, 34, 38));
    strokeRect(buf, S, S, 2, 2, 60, 60, abgr(104, 112, 122));
    // Center seam
    fillRect(buf, S, S, 31, 4, 2, 56, abgr(24, 26, 30));
    // Recessed panels
    strokeRect(buf, S, S, 8, 8, 20, 48, abgr(44, 48, 54));
    strokeRect(buf, S, S, 36, 8, 20, 48, abgr(44, 48, 54));
    fillRect(buf, S, S, 10, 10, 16, 44, abgr(58, 64, 72));
    fillRect(buf, S, S, 38, 10, 16, 44, abgr(58, 64, 72));
    // Handles
    fillRect(buf, S, S, 26, 28, 3, 10, abgr(170, 180, 190));
    fillRect(buf, S, S, 35, 28, 3, 10, abgr(170, 180, 190));

    if (stripeColor) {
      // Hazard stripes on left & right pillars + lock light
      for (let y = 4; y < 60; y++) {
        for (let x = 3; x < 7; x++) {
          const isStripe = ((x + y) >> 2) % 2 === 0;
          buf[y * S + x] = isStripe ? stripeColor : abgr(20, 20, 20);
          buf[y * S + (63 - x)] = isStripe ? stripeColor : abgr(20, 20, 20);
        }
      }
      fillRect(buf, S, S, 27, 14, 10, 8, abgr(20, 20, 24));
      fillRect(buf, S, S, 29, 16, 6, 4, stripeColor);
    }
    return buf;
  }

  function buildExitWall() {
    const S = 64;
    const buf = buildMetalWall();
    // Glowing EXIT sign box
    fillRect(buf, S, S, 10, 8, 44, 18, abgr(18, 22, 24));
    strokeRect(buf, S, S, 10, 8, 44, 18, abgr(150, 160, 170));
    drawText3x5(buf, S, S, 16, 12, 'EXIT', abgr(255, 70, 50), 2);
    // Switch housing
    fillRect(buf, S, S, 22, 32, 20, 22, abgr(34, 38, 44));
    strokeRect(buf, S, S, 22, 32, 20, 22, abgr(130, 140, 150));
    // Illuminated green/red switch button
    fillRect(buf, S, S, 27, 37, 10, 12, abgr(40, 230, 90));
    fillRect(buf, S, S, 29, 39, 6, 4, abgr(170, 255, 190));
    return buf;
  }

  // --- ENEMY SPRITES (64x64) ---
  function drawZombie(attack) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    const skin = abgr(136, 156, 128);
    const skinDark = abgr(92, 108, 86);
    const armor = abgr(74, 96, 62);
    const armorDark = abgr(48, 64, 40);
    const pants = abgr(64, 68, 56);
    const boots = abgr(38, 34, 30);
    const gun = abgr(58, 62, 70);

    // Legs & boots
    fillRect(buf, S, S, 23, 38, 7, 16, pants);
    fillRect(buf, S, S, 34, 38, 7, 16, pants);
    fillRect(buf, S, S, 22, 52, 8, 7, boots);
    fillRect(buf, S, S, 34, 52, 8, 7, boots);

    // Torso
    fillRect(buf, S, S, 21, 20, 22, 20, armor);
    fillRect(buf, S, S, 24, 22, 16, 12, armorDark);
    fillRect(buf, S, S, 21, 36, 22, 3, abgr(45, 36, 28)); // belt

    // Head
    fillEllipse(buf, S, S, 32, 13, 6, 7, skin);
    fillRect(buf, S, S, 27, 7, 10, 3, abgr(58, 48, 38)); // hair/helmet
    pset(buf, S, S, 29, 13, abgr(255, 40, 40)); // red eyes
    pset(buf, S, S, 35, 13, abgr(255, 40, 40));
    fillRect(buf, S, S, 30, 17, 4, 2, skinDark);

    // Arms & Rifle
    if (attack) {
      fillRect(buf, S, S, 16, 22, 6, 12, armor);
      fillRect(buf, S, S, 42, 22, 6, 10, armor);
      fillRect(buf, S, S, 26, 24, 18, 5, gun);
      // Muzzle flash
      fillCircle(buf, S, S, 46, 26, 5, abgr(255, 190, 50));
      fillCircle(buf, S, S, 46, 26, 2, abgr(255, 255, 210));
    } else {
      fillRect(buf, S, S, 15, 22, 6, 14, armor);
      fillRect(buf, S, S, 43, 22, 6, 14, armor);
      fillRect(buf, S, S, 16, 34, 4, 4, skin);
      fillRect(buf, S, S, 28, 28, 17, 4, gun);
    }

    addOutline(buf, S, S, abgr(14, 14, 14));
    return buf;
  }

  function drawZombieDead() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillEllipse(buf, S, S, 32, 55, 20, 6, abgr(135, 16, 16));
    fillRect(buf, S, S, 14, 47, 22, 9, abgr(74, 96, 62));
    fillRect(buf, S, S, 34, 48, 14, 7, abgr(64, 68, 56));
    fillCircle(buf, S, S, 14, 51, 5, abgr(136, 156, 128));
    addOutline(buf, S, S, abgr(14, 14, 14));
    return buf;
  }

  function drawImp(attack) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    const hide = abgr(138, 86, 54);
    const hideDark = abgr(94, 54, 32);
    const spike = abgr(210, 195, 165);

    // Legs
    fillRect(buf, S, S, 22, 38, 7, 19, hideDark);
    fillRect(buf, S, S, 35, 38, 7, 19, hideDark);
    // Torso
    fillEllipse(buf, S, S, 32, 30, 12, 13, hide);
    fillEllipse(buf, S, S, 32, 31, 7, 9, hideDark);
    // Spikes on shoulders
    drawLine(buf, S, S, 20, 22, 17, 17, spike);
    drawLine(buf, S, S, 44, 22, 47, 17, spike);
    // Head & horns
    fillEllipse(buf, S, S, 32, 14, 7, 7, hide);
    drawLine(buf, S, S, 26, 9, 23, 4, spike);
    drawLine(buf, S, S, 38, 9, 41, 4, spike);
    pset(buf, S, S, 29, 13, abgr(255, 220, 40));
    pset(buf, S, S, 35, 13, abgr(255, 220, 40));
    fillRect(buf, S, S, 29, 17, 6, 2, abgr(40, 15, 15));

    // Arms
    if (attack) {
      fillRect(buf, S, S, 13, 19, 8, 6, hide);
      fillRect(buf, S, S, 43, 19, 8, 6, hide);
      fillCircle(buf, S, S, 12, 22, 5, abgr(255, 130, 20));
      fillCircle(buf, S, S, 12, 22, 2, abgr(255, 250, 140));
    } else {
      fillRect(buf, S, S, 15, 22, 6, 15, hide);
      fillRect(buf, S, S, 43, 22, 6, 15, hide);
    }

    addOutline(buf, S, S, abgr(16, 10, 8));
    return buf;
  }

  function drawImpDead() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillEllipse(buf, S, S, 32, 55, 19, 6, abgr(145, 16, 16));
    fillEllipse(buf, S, S, 32, 50, 16, 6, abgr(120, 72, 44));
    fillCircle(buf, S, S, 46, 51, 5, abgr(138, 86, 54));
    addOutline(buf, S, S, abgr(16, 10, 8));
    return buf;
  }

  function drawBaron(attack) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    const flesh = abgr(195, 72, 78);
    const fleshDark = abgr(140, 42, 48);
    const legs = abgr(118, 92, 68);
    const horn = abgr(220, 210, 180);

    // Thick goat legs
    fillRect(buf, S, S, 19, 36, 10, 22, legs);
    fillRect(buf, S, S, 35, 36, 10, 22, legs);
    fillRect(buf, S, S, 18, 56, 11, 5, abgr(35, 28, 22));
    fillRect(buf, S, S, 35, 56, 11, 5, abgr(35, 28, 22));

    // Muscular torso
    fillEllipse(buf, S, S, 32, 26, 16, 15, flesh);
    fillEllipse(buf, S, S, 26, 23, 5, 4, fleshDark);
    fillEllipse(buf, S, S, 38, 23, 5, 4, fleshDark);

    // Head & curved horns
    fillEllipse(buf, S, S, 32, 11, 7, 7, flesh);
    drawLine(buf, S, S, 25, 8, 19, 3, horn);
    drawLine(buf, S, S, 39, 8, 45, 3, horn);
    fillRect(buf, S, S, 28, 10, 2, 2, abgr(120, 255, 80));
    fillRect(buf, S, S, 34, 10, 2, 2, abgr(120, 255, 80));

    // Arms
    if (attack) {
      fillRect(buf, S, S, 8, 16, 10, 8, flesh);
      fillRect(buf, S, S, 46, 16, 10, 8, flesh);
      fillCircle(buf, S, S, 9, 20, 6, abgr(70, 240, 90));
      fillCircle(buf, S, S, 9, 20, 3, abgr(210, 255, 210));
    } else {
      fillRect(buf, S, S, 10, 18, 8, 18, flesh);
      fillRect(buf, S, S, 46, 18, 8, 18, flesh);
    }

    addOutline(buf, S, S, abgr(20, 8, 10));
    return buf;
  }

  function drawBaronDead() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillEllipse(buf, S, S, 32, 55, 24, 7, abgr(145, 16, 16));
    fillEllipse(buf, S, S, 30, 49, 19, 7, abgr(180, 64, 70));
    fillEllipse(buf, S, S, 45, 51, 8, 5, abgr(118, 92, 68));
    addOutline(buf, S, S, abgr(20, 8, 10));
    return buf;
  }

  // --- PICKUPS & PROJECTILES (64x64) ---
  function drawMedkit() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 18, 32, 28, 22, abgr(225, 228, 232));
    strokeRect(buf, S, S, 18, 32, 28, 22, abgr(150, 155, 162));
    fillRect(buf, S, S, 27, 28, 10, 4, abgr(120, 125, 132));
    // Red cross
    fillRect(buf, S, S, 29, 36, 6, 14, abgr(220, 35, 35));
    fillRect(buf, S, S, 25, 40, 14, 6, abgr(220, 35, 35));
    addOutline(buf, S, S, abgr(16, 16, 20));
    return buf;
  }

  function drawArmor() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    const green = abgr(48, 170, 92);
    const dark = abgr(26, 110, 56);
    const hi = abgr(100, 220, 140);
    fillRect(buf, S, S, 18, 24, 28, 30, green);
    fillRect(buf, S, S, 26, 24, 12, 6, 0); // neck cutout
    fillRect(buf, S, S, 22, 32, 20, 16, dark);
    fillRect(buf, S, S, 24, 34, 16, 4, hi);
    addOutline(buf, S, S, abgr(12, 22, 16));
    return buf;
  }

  function drawShells() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 18, 36, 28, 18, abgr(180, 42, 36));
    fillRect(buf, S, S, 18, 36, 28, 5, abgr(220, 185, 65));
    for (let x = 22; x <= 40; x += 6) {
      fillRect(buf, S, S, x, 43, 4, 8, abgr(230, 195, 70));
    }
    addOutline(buf, S, S, abgr(18, 12, 12));
    return buf;
  }

  function drawCells() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 20, 28, 24, 26, abgr(72, 84, 98));
    fillRect(buf, S, S, 24, 24, 16, 4, abgr(130, 145, 160));
    fillRect(buf, S, S, 24, 34, 16, 14, abgr(40, 210, 255));
    fillRect(buf, S, S, 27, 36, 10, 10, abgr(175, 245, 255));
    addOutline(buf, S, S, abgr(12, 16, 22));
    return buf;
  }

  function drawItemShotgun() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 10, 38, 14, 8, abgr(135, 78, 40)); // stock
    fillRect(buf, S, S, 24, 36, 28, 5, abgr(90, 96, 106)); // barrel
    fillRect(buf, S, S, 28, 41, 14, 4, abgr(110, 64, 34)); // pump
    addOutline(buf, S, S, abgr(14, 14, 14));
    return buf;
  }

  function drawItemPlasma() {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 12, 34, 38, 11, abgr(78, 86, 102));
    fillRect(buf, S, S, 24, 36, 18, 5, abgr(45, 215, 255));
    fillRect(buf, S, S, 16, 45, 8, 7, abgr(48, 54, 66));
    addOutline(buf, S, S, abgr(12, 14, 20));
    return buf;
  }

  function drawKey(mainCol, lightCol) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillRect(buf, S, S, 22, 22, 20, 28, mainCol);
    fillRect(buf, S, S, 25, 25, 14, 8, lightCol);
    fillRect(buf, S, S, 28, 36, 8, 10, abgr(24, 24, 28));
    addOutline(buf, S, S, abgr(14, 14, 14));
    return buf;
  }

  function drawProjectile(outer, mid, core) {
    const S = 64;
    const buf = new Uint32Array(S * S);
    fillCircle(buf, S, S, 32, 32, 12, outer);
    fillCircle(buf, S, S, 32, 32, 8, mid);
    fillCircle(buf, S, S, 32, 32, 4, core);
    return buf;
  }

  // --- FIRST-PERSON WEAPONS (96x96) ---
  function drawWeaponPistol(isFire) {
    const W = 96;
    const buf = new Uint32Array(W * W);
    if (isFire) {
      fillCircle(buf, W, W, 48, 34, 14, abgr(255, 160, 30));
      fillCircle(buf, W, W, 48, 34, 8, abgr(255, 245, 150));
      fillCircle(buf, W, W, 48, 34, 4, abgr(255, 255, 255));
    }
    const yOff = isFire ? 4 : 0;
    // Slide & barrel
    fillRect(buf, W, W, 40, 38 + yOff, 16, 30, abgr(88, 94, 104));
    fillRect(buf, W, W, 42, 38 + yOff, 12, 6, abgr(126, 134, 146));
    fillRect(buf, W, W, 46, 35 + yOff, 4, 4, abgr(40, 44, 50)); // sight
    // Hand & grip
    fillRect(buf, W, W, 38, 66 + yOff, 20, 26, abgr(178, 128, 96));
    fillRect(buf, W, W, 40, 74 + yOff, 16, 18, abgr(148, 102, 74));
    addOutline(buf, W, W, abgr(14, 14, 16));
    return { width: W, height: W, data: buf };
  }

  function drawWeaponShotgun(isFire) {
    const W = 96;
    const buf = new Uint32Array(W * W);
    if (isFire) {
      fillCircle(buf, W, W, 48, 28, 18, abgr(255, 130, 20));
      fillCircle(buf, W, W, 48, 28, 11, abgr(255, 235, 110));
      fillCircle(buf, W, W, 48, 28, 5, abgr(255, 255, 255));
    }
    const yOff = isFire ? 5 : 0;
    // Double-thick barrel
    fillRect(buf, W, W, 41, 32 + yOff, 14, 34, abgr(66, 72, 82));
    fillRect(buf, W, W, 43, 32 + yOff, 10, 34, abgr(98, 106, 118));
    // Wood pump/stock
    fillRect(buf, W, W, 38, 60 + yOff, 20, 32, abgr(128, 74, 38));
    fillRect(buf, W, W, 40, 66 + yOff, 16, 26, abgr(96, 52, 24));
    addOutline(buf, W, W, abgr(14, 14, 14));
    return { width: W, height: W, data: buf };
  }

  function drawWeaponPlasma(isFire) {
    const W = 96;
    const buf = new Uint32Array(W * W);
    if (isFire) {
      fillCircle(buf, W, W, 48, 30, 16, abgr(35, 180, 255));
      fillCircle(buf, W, W, 48, 30, 9, abgr(165, 245, 255));
      fillCircle(buf, W, W, 48, 30, 4, abgr(255, 255, 255));
    }
    const yOff = isFire ? 3 : 0;
    // Sci-fi chassis
    fillRect(buf, W, W, 34, 42 + yOff, 28, 48, abgr(68, 76, 92));
    fillRect(buf, W, W, 38, 34 + yOff, 20, 14, abgr(96, 108, 126));
    // Glowing plasma coils
    for (let y = 46; y < 74; y += 6) {
      fillRect(buf, W, W, 40, y + yOff, 16, 4, isFire ? abgr(170, 250, 255) : abgr(40, 200, 255));
    }
    addOutline(buf, W, W, abgr(12, 16, 24));
    return { width: W, height: W, data: buf };
  }

  // --- HUD MARINE FACES (32x32) ---
  function drawFace(mode) {
    const S = 32;
    const buf = new Uint32Array(S * S);
    const skin = mode === 'pain' ? abgr(230, 145, 130) : abgr(206, 158, 124);
    const skinDark = abgr(160, 114, 86);
    const hair = abgr(72, 48, 32);
    const blood = abgr(180, 22, 22);

    // Background & armor collar
    fillRect(buf, S, S, 0, 0, S, S, abgr(34, 36, 40));
    fillRect(buf, S, S, 4, 26, 24, 6, abgr(58, 86, 52));
    // Head
    fillEllipse(buf, S, S, 16, 16, 9, 11, skin);
    fillEllipse(buf, S, S, 16, 7, 9, 4, hair);
    fillRect(buf, S, S, 14, 15, 4, 4, skinDark); // nose

    // Eyes
    if (mode === 'pain') {
      drawLine(buf, S, S, 9, 13, 13, 14, abgr(30, 20, 20));
      drawLine(buf, S, S, 19, 14, 23, 13, abgr(30, 20, 20));
    } else {
      fillRect(buf, S, S, 10, 13, 3, 2, abgr(240, 240, 240));
      fillRect(buf, S, S, 19, 13, 3, 2, abgr(240, 240, 240));
      pset(buf, S, S, 11, 13, abgr(30, 90, 160));
      pset(buf, S, S, 20, 13, abgr(30, 90, 160));
    }

    // Mouth
    if (mode === 'grin') {
      fillRect(buf, S, S, 11, 21, 10, 3, abgr(235, 235, 225));
      strokeRect(buf, S, S, 11, 21, 10, 3, abgr(60, 25, 25));
    } else if (mode === 'pain' || mode === 'critical') {
      fillRect(buf, S, S, 12, 20, 8, 4, abgr(70, 18, 18));
    } else {
      fillRect(buf, S, S, 12, 22, 8, 2, abgr(90, 48, 42));
    }

    // Damage / blood overlays
    if (mode === 'bruised' || mode === 'hurt' || mode === 'critical') {
      fillRect(buf, S, S, 9, 16, 3, 2, abgr(145, 72, 80));
    }
    if (mode === 'hurt' || mode === 'critical') {
      fillRect(buf, S, S, 19, 9, 3, 5, blood);
      fillRect(buf, S, S, 10, 19, 2, 4, blood);
    }
    if (mode === 'critical') {
      fillRect(buf, S, S, 11, 8, 4, 6, blood);
      fillRect(buf, S, S, 18, 17, 4, 5, blood);
    }

    return { width: S, height: S, data: buf };
  }

  let initialized = false;

  DOOM.Assets = {
    textures: {},
    sprites: {},
    weapons: {},
    faces: {},

    init: function () {
      if (initialized) return;
      initialized = true;

      this.textures = {
        1: buildMetalWall(),
        2: buildStoneWall(),
        3: buildHellWall(),
        4: buildDoorTexture(0),
        5: buildDoorTexture(abgr(250, 215, 40)),
        6: buildDoorTexture(abgr(235, 45, 45)),
        7: buildExitWall(),
      };

      const zIdle = drawZombie(false);
      const zAtk = drawZombie(true);
      const iIdle = drawImp(false);
      const iAtk = drawImp(true);
      const bIdle = drawBaron(false);
      const bAtk = drawBaron(true);

      this.sprites = {
        zombie_idle: zIdle,
        zombie_attack: zAtk,
        zombie_hurt: makeHurtVariant(zIdle),
        zombie_dead: drawZombieDead(),

        imp_idle: iIdle,
        imp_attack: iAtk,
        imp_hurt: makeHurtVariant(iIdle),
        imp_dead: drawImpDead(),

        baron_idle: bIdle,
        baron_attack: bAtk,
        baron_hurt: makeHurtVariant(bIdle),
        baron_dead: drawBaronDead(),

        item_medkit: drawMedkit(),
        item_armor: drawArmor(),
        item_shells: drawShells(),
        item_cells: drawCells(),
        item_shotgun: drawItemShotgun(),
        item_plasma: drawItemPlasma(),
        item_key_yellow: drawKey(abgr(240, 200, 35), abgr(255, 245, 130)),
        item_key_red: drawKey(abgr(215, 35, 35), abgr(255, 125, 125)),

        proj_fireball: drawProjectile(abgr(220, 70, 15), abgr(255, 165, 35), abgr(255, 250, 180)),
        proj_hellball: drawProjectile(abgr(35, 175, 45), abgr(110, 250, 115), abgr(220, 255, 220)),
        proj_plasma: drawProjectile(abgr(20, 125, 235), abgr(85, 215, 255), abgr(230, 255, 255)),
      };

      this.weapons = {
        pistol: {
          idle: drawWeaponPistol(false),
          fire: drawWeaponPistol(true),
        },
        shotgun: {
          idle: drawWeaponShotgun(false),
          fire: drawWeaponShotgun(true),
        },
        plasma: {
          idle: drawWeaponPlasma(false),
          fire: drawWeaponPlasma(true),
        },
      };

      this.faces = {
        healthy: drawFace('healthy'),
        bruised: drawFace('bruised'),
        hurt: drawFace('hurt'),
        critical: drawFace('critical'),
        pain: drawFace('pain'),
        grin: drawFace('grin'),
      };
    },
  };
})();
