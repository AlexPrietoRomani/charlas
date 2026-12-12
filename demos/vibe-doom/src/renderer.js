(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  function packABGR(r, g, b, a) {
    return (((a & 255) << 24) | ((b & 255) << 16) | ((g & 255) << 8) | (r & 255)) >>> 0;
  }

  function shadeAndFog(col, shade, fogR, fogG, fogB, fogFactor) {
    const r0 = (col & 255) * shade;
    const g0 = ((col >>> 8) & 255) * shade;
    const b0 = ((col >>> 16) & 255) * shade;
    const inv = 1 - fogFactor;
    const r = (r0 * inv + fogR * fogFactor) | 0;
    const g = (g0 * inv + fogG * fogFactor) | 0;
    const b = (b0 * inv + fogB * fogFactor) | 0;
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }

  function lerpColor(c1, c2, t) {
    const inv = 1 - t;
    const r = (c1[0] * inv + c2[0] * t) | 0;
    const g = (c1[1] * inv + c2[1] * t) | 0;
    const b = (c1[2] * inv + c2[2] * t) | 0;
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }

  function blendPixel(dst, srcR, srcG, srcB, alpha) {
    const inv = 1 - alpha;
    const dr = dst & 255;
    const dg = (dst >>> 8) & 255;
    const db = (dst >>> 16) & 255;
    const r = (dr * inv + srcR * alpha) | 0;
    const g = (dg * inv + srcG * alpha) | 0;
    const b = (db * inv + srcB * alpha) | 0;
    return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return m + ':' + (rem < 10 ? '0' + rem : rem);
  }

  const Renderer = {
    canvas: null,
    ctx: null,
    imageData: null,
    buf32: null,
    zBuffer: null,

    init(canvas) {
      const cfg = DOOM.Config;
      const w = cfg.WIDTH;
      const h = cfg.HEIGHT;
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      if (this.ctx && typeof this.ctx.createImageData === 'function') {
        this.imageData = this.ctx.createImageData(w, h);
      } else {
        this.imageData = new ImageData(w, h);
      }
      this.buf32 = new Uint32Array(this.imageData.data.buffer);
      this.zBuffer = new Float32Array(w);
    },

    render(state, appMode, showMinimap) {
      if (!this.ctx || !this.buf32) return;
      const cfg = DOOM.Config;
      const W = cfg.WIDTH;
      const H = cfg.HEIGHT;
      const VH = cfg.VIEW_HEIGHT;

      if (state && state.level && state.player) {
        this._render3D(state);
        this._renderSprites(state);
        this._renderWeapon(state);
        this._renderFlashes(state);
        this._renderHudBg(state);
      } else {
        this.buf32.fill(0xff000000);
      }

      this.ctx.putImageData(this.imageData, 0, 0);

      if (state && state.level && state.player) {
        this._renderHudText(state);
        if (state.message && state.message.timer > 0 && state.message.text) {
          this._renderMessageBanner(state.message.text);
        }
        if (showMinimap && appMode === 'PLAYING') {
          this._renderMinimap(state);
        }
      }

      if (appMode && appMode !== 'PLAYING') {
        this._renderOverlay(appMode, state, W, H, VH);
      }
    },

    _render3D(state) {
      const cfg = DOOM.Config;
      const CELL = cfg.CELL;
      const W = cfg.WIDTH;
      const VH = cfg.VIEW_HEIGHT;
      const halfVH = VH >> 1;
      const buf = this.buf32;
      const theme = state.level.theme;
      const fogR = theme.fog[0];
      const fogG = theme.fog[1];
      const fogB = theme.fog[2];
      const fogDist = theme.fogDist || 12;

      // Ceiling & floor gradients
      for (let y = 0; y < halfVH; y++) {
        const c = lerpColor(theme.ceilTop, theme.ceilHorizon, y / halfVH);
        const row = y * W;
        buf.fill(c, row, row + W);
      }
      for (let y = halfVH; y < VH; y++) {
        const c = lerpColor(theme.floorHorizon, theme.floorBottom, (y - halfVH) / halfVH);
        const row = y * W;
        buf.fill(c, row, row + W);
      }

      const player = state.player;
      const dirX = Math.cos(player.angle);
      const dirY = Math.sin(player.angle);
      const planeX = -dirY * 0.66;
      const planeY = dirX * 0.66;
      const grid = state.grid;
      const gw = state.width;
      const gh = state.height;
      const textures = DOOM.Assets.textures;

      for (let x = 0; x < W; x++) {
        const cameraX = (2 * x) / W - 1;
        const rayDirX = dirX + planeX * cameraX;
        const rayDirY = dirY + planeY * cameraX;

        const deltaDistX = rayDirX === 0 ? 1e30 : Math.abs(1 / rayDirX);
        const deltaDistY = rayDirY === 0 ? 1e30 : Math.abs(1 / rayDirY);

        let mapX = Math.floor(player.x);
        let mapY = Math.floor(player.y);

        let stepX, sideDistX;
        if (rayDirX < 0) {
          stepX = -1;
          sideDistX = (player.x - mapX) * deltaDistX;
        } else {
          stepX = 1;
          sideDistX = (mapX + 1.0 - player.x) * deltaDistX;
        }

        let stepY, sideDistY;
        if (rayDirY < 0) {
          stepY = -1;
          sideDistY = (player.y - mapY) * deltaDistY;
        } else {
          stepY = 1;
          sideDistY = (mapY + 1.0 - player.y) * deltaDistY;
        }

        let hitCell = CELL.WALL_METAL;
        let side = 0;
        let perpWallDist = 16;
        let wallX = 0;

        for (let step = 0; step < 64; step++) {
          if (sideDistX < sideDistY) {
            sideDistX += deltaDistX;
            mapX += stepX;
            side = 0;
          } else {
            sideDistY += deltaDistY;
            mapY += stepY;
            side = 1;
          }

          if (mapX < 0 || mapX >= gw || mapY < 0 || mapY >= gh) {
            hitCell = CELL.WALL_METAL;
            perpWallDist = side === 0
              ? (mapX - player.x + (1 - stepX) / 2) / (rayDirX || 1e-6)
              : (mapY - player.y + (1 - stepY) / 2) / (rayDirY || 1e-6);
            break;
          }

          const cell = grid[mapY][mapX];
          if (cell === CELL.EMPTY) continue;

          if (cell === CELL.DOOR || cell === CELL.DOOR_YELLOW || cell === CELL.DOOR_RED) {
            const door = state.doors[mapX + ',' + mapY];
            const openAmt = door ? door.openAmount : 0;
            if (openAmt >= 0.99) continue;

            if (side === 0) {
              const distMid = (mapX + 0.5 - player.x) / (rayDirX || 1e-6);
              const yMid = player.y + distMid * rayDirY;
              if (Math.floor(yMid) === mapY && distMid > 0) {
                const frac = yMid - mapY;
                if (frac >= openAmt) {
                  hitCell = cell;
                  perpWallDist = distMid;
                  wallX = frac - openAmt;
                  break;
                }
              }
            } else {
              const distMid = (mapY + 0.5 - player.y) / (rayDirY || 1e-6);
              const xMid = player.x + distMid * rayDirX;
              if (Math.floor(xMid) === mapX && distMid > 0) {
                const frac = xMid - mapX;
                if (frac >= openAmt) {
                  hitCell = cell;
                  perpWallDist = distMid;
                  wallX = frac - openAmt;
                  break;
                }
              }
            }
            continue;
          }

          hitCell = cell;
          if (side === 0) {
            perpWallDist = (mapX - player.x + (1 - stepX) / 2) / (rayDirX || 1e-6);
            wallX = player.y + perpWallDist * rayDirY;
          } else {
            perpWallDist = (mapY - player.y + (1 - stepY) / 2) / (rayDirY || 1e-6);
            wallX = player.x + perpWallDist * rayDirX;
          }
          wallX -= Math.floor(wallX);
          break;
        }

        if (perpWallDist < 0.05) perpWallDist = 0.05;
        this.zBuffer[x] = perpWallDist;

        const lineHeight = Math.floor(VH / perpWallDist);
        let drawStart = Math.floor(-lineHeight / 2 + halfVH);
        let drawEnd = Math.floor(lineHeight / 2 + halfVH);
        if (drawStart < 0) drawStart = 0;
        if (drawEnd >= VH) drawEnd = VH - 1;

        const tex = textures[hitCell] || textures[1];
        let texX = Math.floor(wallX * 64) & 63;
        if ((side === 0 && rayDirX > 0) || (side === 1 && rayDirY < 0)) {
          texX = 63 - texX;
        }

        const shade = side === 1 ? 0.76 : 1.0;
        const fogFactor = Math.min(1, Math.max(0, perpWallDist / fogDist));
        const stepTex = 64 / lineHeight;
        let texPos = (drawStart - halfVH + lineHeight / 2) * stepTex;

        for (let y = drawStart; y <= drawEnd; y++) {
          const texY = Math.floor(texPos) & 63;
          texPos += stepTex;
          const col = tex[(texY << 6) + texX];
          buf[y * W + x] = shadeAndFog(col, shade, fogR, fogG, fogB, fogFactor);
        }
      }
    },

    _renderSprites(state) {
      const cfg = DOOM.Config;
      const W = cfg.WIDTH;
      const VH = cfg.VIEW_HEIGHT;
      const halfVH = VH >> 1;
      const buf = this.buf32;
      const sprites = DOOM.Assets.sprites;
      const player = state.player;
      const theme = state.level.theme;
      const fogR = theme.fog[0];
      const fogG = theme.fog[1];
      const fogB = theme.fog[2];
      const fogDist = theme.fogDist || 12;

      const list = [];

      if (state.enemies) {
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          let key = e.type + '_idle';
          if (e.dead || e.hp <= 0 || e.state === 'dead') {
            key = e.type + '_dead';
          } else if (e.hurtTimer > 0 || e.state === 'hurt') {
            key = e.type + '_hurt';
          } else if (e.attackTimer > 0 || e.state === 'attack') {
            key = e.type + '_attack';
          }
          const dx = e.x - player.x;
          const dy = e.y - player.y;
          list.push({ x: e.x, y: e.y, distSq: dx * dx + dy * dy, tex: sprites[key] });
        }
      }

      if (state.items) {
        for (let i = 0; i < state.items.length; i++) {
          const it = state.items[i];
          if (it.collected) continue;
          const dx = it.x - player.x;
          const dy = it.y - player.y;
          list.push({ x: it.x, y: it.y, distSq: dx * dx + dy * dy, tex: sprites['item_' + it.type] });
        }
      }

      if (state.projectiles) {
        for (let i = 0; i < state.projectiles.length; i++) {
          const p = state.projectiles[i];
          if (p.dead) continue;
          const dx = p.x - player.x;
          const dy = p.y - player.y;
          const pKey = 'proj_' + (p.type || 'plasma');
          list.push({ x: p.x, y: p.y, distSq: dx * dx + dy * dy, tex: sprites[pKey] });
        }
      }

      list.sort((a, b) => b.distSq - a.distSq);

      const dirX = Math.cos(player.angle);
      const dirY = Math.sin(player.angle);
      const planeX = -dirY * 0.66;
      const planeY = dirX * 0.66;
      const invDet = 1.0 / (planeX * dirY - dirX * planeY);

      for (let i = 0; i < list.length; i++) {
        const sp = list[i];
        if (!sp.tex) continue;

        const dx = sp.x - player.x;
        const dy = sp.y - player.y;
        const transformX = invDet * (dirY * dx - dirX * dy);
        const transformY = invDet * (-planeY * dx + planeX * dy);
        if (transformY <= 0.12) continue;

        const screenX = Math.floor((W / 2) * (1 + transformX / transformY));
        const spriteH = Math.abs(Math.floor(VH / transformY));
        const spriteW = spriteH;

        let drawStartY = Math.floor(-spriteH / 2 + halfVH);
        let drawEndY = Math.floor(spriteH / 2 + halfVH);
        if (drawStartY < 0) drawStartY = 0;
        if (drawEndY >= VH) drawEndY = VH - 1;

        let drawStartX = Math.floor(-spriteW / 2 + screenX);
        let drawEndX = Math.floor(spriteW / 2 + screenX);
        if (drawStartX < 0) drawStartX = 0;
        if (drawEndX >= W) drawEndX = W - 1;

        const fogFactor = Math.min(1, Math.max(0, transformY / fogDist));
        const tex = sp.tex;

        for (let stripe = drawStartX; stripe <= drawEndX; stripe++) {
          if (transformY >= this.zBuffer[stripe]) continue;
          const texX = Math.floor(((stripe - (-spriteW / 2 + screenX)) * 64) / spriteW) & 63;
          for (let y = drawStartY; y <= drawEndY; y++) {
            const d = y - (-spriteH / 2 + halfVH);
            const texY = Math.floor((d * 64) / spriteH) & 63;
            const col = tex[(texY << 6) + texX];
            if ((col >>> 24) === 0) continue;
            buf[y * W + stripe] = shadeAndFog(col, 1.0, fogR, fogG, fogB, fogFactor);
          }
        }
      }
    },

    _renderWeapon(state) {
      const cfg = DOOM.Config;
      const W = cfg.WIDTH;
      const VH = cfg.VIEW_HEIGHT;
      const buf = this.buf32;
      const player = state.player;
      const weaponId = player.currentWeapon || 'pistol';
      const wSet = DOOM.Assets.weapons[weaponId];
      if (!wSet) return;
      const frame = player.fireAnimTimer > 0 ? wSet.fire : wSet.idle;
      if (!frame || !frame.data) return;

      const bobX = Math.cos(player.bobPhase || 0) * 6 * (player.bobAmount || 0);
      const bobY = Math.abs(Math.sin(player.bobPhase || 0)) * 6 * (player.bobAmount || 0);
      const recoilY = player.fireAnimTimer > 0 ? 8 : 0;

      const drawSize = 144;
      const startX = Math.floor((W - drawSize) / 2 + bobX);
      const startY = Math.floor(VH - drawSize + 10 + bobY + recoilY);

      const srcW = frame.width;
      const srcH = frame.height;
      const data = frame.data;

      for (let dy = 0; dy < drawSize; dy++) {
        const py = startY + dy;
        if (py < 0 || py >= VH) continue;
        const sy = Math.floor((dy * srcH) / drawSize);
        const rowOffset = py * W;
        const srcRow = sy * srcW;

        for (let dx = 0; dx < drawSize; dx++) {
          const px = startX + dx;
          if (px < 0 || px >= W) continue;
          const sx = Math.floor((dx * srcW) / drawSize);
          const col = data[srcRow + sx];
          if ((col >>> 24) === 0) continue;
          buf[rowOffset + px] = col;
        }
      }
    },

    _renderFlashes(state) {
      const cfg = DOOM.Config;
      const count = cfg.WIDTH * cfg.VIEW_HEIGHT;
      const buf = this.buf32;
      const player = state.player;

      if (player.painFlash > 0) {
        const alpha = Math.min(0.55, player.painFlash * 0.8);
        for (let i = 0; i < count; i++) {
          buf[i] = blendPixel(buf[i], 220, 20, 20, alpha);
        }
      }
      if (player.pickupFlash > 0) {
        const alpha = Math.min(0.35, player.pickupFlash * 0.7);
        for (let i = 0; i < count; i++) {
          buf[i] = blendPixel(buf[i], 255, 215, 60, alpha);
        }
      }
    },

    _renderHudBg(state) {
      const cfg = DOOM.Config;
      const W = cfg.WIDTH;
      const VH = cfg.VIEW_HEIGHT;
      const H = cfg.HEIGHT;
      const buf = this.buf32;

      const bg = packABGR(48, 48, 54, 255);
      const borderTop = packABGR(110, 110, 120, 255);
      const borderDark = packABGR(22, 22, 26, 255);
      const panelBg = packABGR(30, 30, 34, 255);

      for (let y = VH; y < H; y++) {
        const row = y * W;
        const col = y === VH ? borderTop : y === H - 1 ? borderDark : bg;
        buf.fill(col, row, row + W);
      }

      // Vertical panel dividers
      const dividers = [74, 150, 218, 262, 338, 412];
      for (let d = 0; d < dividers.length; d++) {
        const dx = dividers[d];
        for (let y = VH + 2; y < H - 2; y++) {
          buf[y * W + dx] = borderDark;
          buf[y * W + dx + 1] = borderTop;
        }
      }

      // Face box background
      for (let y = VH + 4; y < H - 4; y++) {
        const row = y * W;
        buf.fill(panelBg, row + 223, row + 257);
      }

      // Marine face (32x32 centered at x=224, y=262)
      const p = state.player;
      let faceKey = 'healthy';
      if (p.facePainTimer > 0) faceKey = 'pain';
      else if (p.faceGrinTimer > 0) faceKey = 'grin';
      else if (p.hp > 75) faceKey = 'healthy';
      else if (p.hp > 50) faceKey = 'bruised';
      else if (p.hp > 25) faceKey = 'hurt';
      else faceKey = 'critical';

      const face = DOOM.Assets.faces && DOOM.Assets.faces[faceKey];
      if (face && face.data) {
        const fx0 = 224;
        const fy0 = VH + 6;
        for (let sy = 0; sy < face.height; sy++) {
          const py = fy0 + sy;
          if (py >= H) break;
          for (let sx = 0; sx < face.width; sx++) {
            const col = face.data[sy * face.width + sx];
            if ((col >>> 24) === 0) continue;
            buf[py * W + fx0 + sx] = col;
          }
        }
      }
    },

    _renderHudText(state) {
      const ctx = this.ctx;
      const cfg = DOOM.Config;
      const VH = cfg.VIEW_HEIGHT;
      const p = state.player;
      const wDef = cfg.WEAPONS[p.currentWeapon || 'pistol'];
      const ammoText = wDef && wDef.ammoType ? String(p.ammo[wDef.ammoType] || 0) : '∞';

      ctx.save();
      ctx.textBaseline = 'top';
      ctx.textAlign = 'center';

      // Labels
      ctx.fillStyle = '#a0a0aa';
      ctx.font = 'bold 9px monospace';
      ctx.fillText('MUNI', 37, VH + 5);
      ctx.fillText('SALUD', 112, VH + 5);
      ctx.fillText('ARMAD', 300, VH + 5);
      ctx.fillText('ARMAS', 184, VH + 5);
      ctx.fillText('LLAVES', 375, VH + 5);
      ctx.fillText('NIVEL', 446, VH + 5);

      // Big values
      ctx.font = 'bold 18px monospace';
      ctx.fillStyle = '#e63939';
      ctx.fillText(ammoText, 37, VH + 17);
      ctx.fillText(Math.max(0, Math.ceil(p.hp)) + '%', 112, VH + 17);
      ctx.fillStyle = '#4ea8de';
      ctx.fillText(Math.max(0, Math.ceil(p.armor)) + '%', 300, VH + 17);

      // Weapon slots 1 2 3
      ctx.font = 'bold 12px monospace';
      const slots = [
        { k: '1', id: 'pistol', x: 164 },
        { k: '2', id: 'shotgun', x: 184 },
        { k: '3', id: 'plasma', x: 204 },
      ];
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        const owned = p.weapons && p.weapons[s.id];
        const active = p.currentWeapon === s.id;
        ctx.fillStyle = active ? '#ffd166' : owned ? '#d0d0d8' : '#55555e';
        ctx.fillText(s.k, s.x, VH + 19);
      }

      // Keys
      if (p.keys && p.keys.yellow) {
        ctx.fillStyle = '#ffd60a';
        ctx.fillRect(356, VH + 19, 14, 10);
        ctx.strokeStyle = '#665200';
        ctx.strokeRect(356, VH + 19, 14, 10);
      } else {
        ctx.strokeStyle = '#55555e';
        ctx.strokeRect(356, VH + 19, 14, 10);
      }
      if (p.keys && p.keys.red) {
        ctx.fillStyle = '#e63946';
        ctx.fillRect(378, VH + 19, 14, 10);
        ctx.strokeStyle = '#5c1016';
        ctx.strokeRect(378, VH + 19, 14, 10);
      } else {
        ctx.strokeStyle = '#55555e';
        ctx.strokeRect(378, VH + 19, 14, 10);
      }

      // Level ID & Mute
      ctx.fillStyle = '#ffd166';
      ctx.font = 'bold 12px monospace';
      ctx.fillText(state.level.id || 'E1M1', 446, VH + 16);

      if (DOOM.AudioFX && DOOM.AudioFX.muted) {
        ctx.fillStyle = '#e63946';
        ctx.font = 'bold 9px monospace';
        ctx.fillText('MUTE', 446, VH + 31);
      }

      ctx.restore();
    },

    _renderMessageBanner(text) {
      const ctx = this.ctx;
      const W = DOOM.Config.WIDTH;
      ctx.save();
      ctx.font = 'bold 11px monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      const tw = Math.min(W - 24, text.length * 7 + 16);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect((W - tw) / 2, 6, tw, 18);
      ctx.fillStyle = '#ffd166';
      ctx.fillText(text, W / 2, 10);
      ctx.restore();
    },

    _renderMinimap(state) {
      const ctx = this.ctx;
      const CELL = DOOM.Config.CELL;
      const cs = 4;
      const ox = 8;
      const oy = 8;
      const gw = state.width;
      const gh = state.height;

      ctx.save();
      ctx.fillStyle = 'rgba(10, 12, 16, 0.68)';
      ctx.fillRect(ox - 2, oy - 2, gw * cs + 4, gh * cs + 4);

      for (let y = 0; y < gh; y++) {
        for (let x = 0; x < gw; x++) {
          const c = state.grid[y][x];
          if (c === CELL.EMPTY) continue;
          if (c === CELL.DOOR) ctx.fillStyle = '#8d99ae';
          else if (c === CELL.DOOR_YELLOW) ctx.fillStyle = '#ffd60a';
          else if (c === CELL.DOOR_RED) ctx.fillStyle = '#e63946';
          else if (c === CELL.EXIT) ctx.fillStyle = '#06d6a0';
          else ctx.fillStyle = '#6c757d';
          ctx.fillRect(ox + x * cs, oy + y * cs, cs, cs);
        }
      }

      if (state.enemies) {
        ctx.fillStyle = '#ff3b3b';
        for (let i = 0; i < state.enemies.length; i++) {
          const e = state.enemies[i];
          if (e.dead || e.hp <= 0 || !e.alerted) continue;
          ctx.fillRect(ox + e.x * cs - 1.5, oy + e.y * cs - 1.5, 3, 3);
        }
      }

      // Player arrow
      const p = state.player;
      const px = ox + p.x * cs;
      const py = oy + p.y * cs;
      ctx.fillStyle = '#38b000';
      ctx.fillRect(px - 2, py - 2, 4, 4);
      ctx.strokeStyle = '#9ef01a';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(p.angle) * 6, py + Math.sin(p.angle) * 6);
      ctx.stroke();

      ctx.restore();
    },

    _renderOverlay(appMode, state, W, H, VH) {
      const ctx = this.ctx;
      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (appMode === 'TITLE') {
        ctx.fillStyle = 'rgba(8, 6, 10, 0.82)';
        ctx.fillRect(0, 0, W, H);

        ctx.fillStyle = '#b5171e';
        ctx.font = 'bold 46px monospace';
        ctx.fillText('DOOM', W / 2 + 2, 58);
        ctx.fillStyle = '#ff3b30';
        ctx.fillText('DOOM', W / 2, 56);

        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 11px monospace';
        ctx.fillText('EDICION AUTONOMA HTML5', W / 2, 92);

        ctx.fillStyle = '#d8d8e0';
        ctx.font = '10px monospace';
        const lines = [
          'MOVER: W A S D / FLECHAS   CORRER: SHIFT',
          'GIRAR: RATON / <- ->       DISPARAR: CLIC / F / CTRL',
          'USAR PUERTA/EXIT: E / ESPACIO   ARMAS: 1 2 3 / RUEDA',
          'MAPA: TAB   SILENCIO: M   PAUSA: P / ESC',
        ];
        for (let i = 0; i < lines.length; i++) {
          ctx.fillText(lines[i], W / 2, 134 + i * 18);
        }

        ctx.fillStyle = '#06d6a0';
        ctx.font = 'bold 13px monospace';
        ctx.fillText('PRESIONA ENTER O CLIC PARA JUGAR', W / 2, 245);
      } else if (appMode === 'PAUSED') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
        ctx.fillRect(0, 0, W, VH);
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 28px monospace';
        ctx.fillText('PAUSA', W / 2, VH / 2 - 16);
        ctx.fillStyle = '#ffffff';
        ctx.font = '11px monospace';
        ctx.fillText('PRESIONA P O ESC PARA CONTINUAR', W / 2, VH / 2 + 18);
      } else if (appMode === 'LEVEL_CLEAR') {
        ctx.fillStyle = 'rgba(0, 0, 0, 0.75)';
        ctx.fillRect(0, 0, W, VH);
        ctx.fillStyle = '#06d6a0';
        ctx.font = 'bold 24px monospace';
        ctx.fillText('NIVEL COMPLETADO', W / 2, 68);

        if (state && state.player) {
          const totalE = state.enemies ? state.enemies.length : 0;
          ctx.fillStyle = '#e0e0e8';
          ctx.font = '12px monospace';
          ctx.fillText(state.level.id + ' - ' + state.level.name, W / 2, 102);
          ctx.fillText('ENEMIGOS: ' + state.player.kills + ' / ' + totalE, W / 2, 132);
          ctx.fillText('TIEMPO: ' + formatTime(state.levelTime), W / 2, 154);
        }

        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('PRESIONA ENTER O ESPACIO PARA CONTINUAR', W / 2, 206);
      } else if (appMode === 'GAME_OVER') {
        ctx.fillStyle = 'rgba(90, 0, 0, 0.72)';
        ctx.fillRect(0, 0, W, VH);
        ctx.fillStyle = '#ff3b30';
        ctx.font = 'bold 32px monospace';
        ctx.fillText('HAS MUERTO', W / 2, VH / 2 - 18);
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('PRESIONA R O ENTER PARA REINICIAR', W / 2, VH / 2 + 20);
      } else if (appMode === 'VICTORY') {
        ctx.fillStyle = 'rgba(8, 12, 18, 0.85)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 30px monospace';
        ctx.fillText('¡VICTORIA!', W / 2, 64);
        ctx.fillStyle = '#06d6a0';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('HAS COMPLETADO LOS 3 NIVELES', W / 2, 98);

        if (state && state.player) {
          const p = state.player;
          const acc = p.shotsFired > 0 ? Math.round((p.shotsHit / p.shotsFired) * 100) : 0;
          ctx.fillStyle = '#e0e0e8';
          ctx.font = '12px monospace';
          ctx.fillText('BAJAS TOTALES: ' + p.totalKills, W / 2, 140);
          ctx.fillText('TIEMPO TOTAL: ' + formatTime(state.totalTime), W / 2, 164);
          ctx.fillText('PRECISION: ' + acc + '%', W / 2, 188);
        }

        ctx.fillStyle = '#ffd166';
        ctx.font = 'bold 12px monospace';
        ctx.fillText('PRESIONA ENTER PARA JUGAR DE NUEVO', W / 2, 240);
      }

      ctx.restore();
    },
  };

  DOOM.Renderer = Renderer;
})();
