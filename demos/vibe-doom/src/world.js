(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  function playSfx(name) {
    if (DOOM.AudioFX && typeof DOOM.AudioFX.play === 'function') {
      DOOM.AudioFX.play(name);
    }
  }

  function createLevelState(levelIndex, prevPlayer) {
    const levels = DOOM.Levels || [];
    const idx = Math.max(0, Math.min(levelIndex | 0, levels.length - 1));
    const level = levels[idx];
    const CELL = DOOM.Config.CELL;

    const grid = level.grid.map((row) => row.slice());
    const height = grid.length;
    const width = grid[0].length;

    const doors = {};
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const c = grid[y][x];
        if (c === CELL.DOOR || c === CELL.DOOR_YELLOW || c === CELL.DOOR_RED) {
          doors[x + ',' + y] = {
            x,
            y,
            type: c,
            openAmount: 0,
            state: 'closed',
            timer: 0
          };
        }
      }
    }

    const player = {
      x: level.spawn.x,
      y: level.spawn.y,
      angle: level.spawn.angle || 0,
      hp: prevPlayer ? Math.max(50, prevPlayer.hp) : DOOM.Config.PLAYER.maxHp,
      armor: prevPlayer ? prevPlayer.armor : 0,
      weapons: prevPlayer
        ? {
            pistol: Boolean(prevPlayer.weapons && prevPlayer.weapons.pistol),
            shotgun: Boolean(prevPlayer.weapons && prevPlayer.weapons.shotgun),
            plasma: Boolean(prevPlayer.weapons && prevPlayer.weapons.plasma)
          }
        : { pistol: true, shotgun: false, plasma: false },
      currentWeapon: prevPlayer ? prevPlayer.currentWeapon || 'pistol' : 'pistol',
      ammo: prevPlayer
        ? {
            shells: (prevPlayer.ammo && prevPlayer.ammo.shells) || 0,
            cells: (prevPlayer.ammo && prevPlayer.ammo.cells) || 0
          }
        : { shells: 0, cells: 0 },
      keys: { yellow: false, red: false },
      weaponCooldown: 0,
      fireAnimTimer: 0,
      bobPhase: 0,
      bobAmount: 0,
      painFlash: 0,
      pickupFlash: 0,
      facePainTimer: 0,
      faceGrinTimer: 0,
      kills: 0,
      totalKills: prevPlayer ? prevPlayer.totalKills || 0 : 0,
      shotsFired: prevPlayer ? prevPlayer.shotsFired || 0 : 0,
      shotsHit: prevPlayer ? prevPlayer.shotsHit || 0 : 0
    };

    const enemyDefs = DOOM.Config.ENEMY_TYPES;
    const enemies = (level.enemies || []).map((e, i) => {
      const def = enemyDefs[e.type];
      return {
        id: i,
        type: e.type,
        x: e.x,
        y: e.y,
        hp: def.hp,
        maxHp: def.hp,
        speed: def.speed,
        attackRange: def.attackRange,
        attackCooldown: def.attackCooldown,
        damage: def.damage,
        isHitscan: Boolean(def.isHitscan),
        projSpeed: def.projSpeed || 0,
        projType: def.projType || null,
        radius: def.radius || 0.35,
        score: def.score || 100,
        state: 'idle',
        alerted: false,
        attackTimer: 0.25,
        hurtTimer: 0,
        attackAnimTimer: 0,
        dead: false,
        bobPhase: (i * 1.37) % (Math.PI * 2)
      };
    });

    const items = (level.items || []).map((it, i) => ({
      type: it.type,
      x: it.x,
      y: it.y,
      collected: false,
      bobPhase: (i * 0.91) % (Math.PI * 2)
    }));

    return {
      levelIndex: idx,
      level,
      grid,
      width,
      height,
      doors,
      player,
      enemies,
      items,
      projectiles: [],
      message: { text: '', timer: 0 },
      levelTime: 0,
      totalTime: prevPlayer && prevPlayer._totalTime ? prevPlayer._totalTime : 0,
      levelCleared: false,
      gameOver: false
    };
  }

  function isSolidCell(state, gx, gy) {
    if (gx < 0 || gy < 0 || gx >= state.width || gy >= state.height) {
      return true;
    }
    const CELL = DOOM.Config.CELL;
    const cell = state.grid[gy][gx];
    if (cell === CELL.EMPTY) return false;
    if (cell === CELL.DOOR || cell === CELL.DOOR_YELLOW || cell === CELL.DOOR_RED) {
      const door = state.doors[gx + ',' + gy];
      return !door || door.openAmount < 0.75;
    }
    return true;
  }

  function canMoveTo(state, x, y, radius) {
    const r = radius;
    return (
      !isSolidCell(state, Math.floor(x - r), Math.floor(y - r)) &&
      !isSolidCell(state, Math.floor(x + r), Math.floor(y - r)) &&
      !isSolidCell(state, Math.floor(x - r), Math.floor(y + r)) &&
      !isSolidCell(state, Math.floor(x + r), Math.floor(y + r))
    );
  }

  function hasLineOfSight(state, x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-6) return true;

    const dirX = dx / dist;
    const dirY = dy / dist;

    let mapX = Math.floor(x1);
    let mapY = Math.floor(y1);
    const targetX = Math.floor(x2);
    const targetY = Math.floor(y2);

    const deltaDistX = dirX === 0 ? 1e30 : Math.abs(1 / dirX);
    const deltaDistY = dirY === 0 ? 1e30 : Math.abs(1 / dirY);

    let stepX, stepY, sideDistX, sideDistY;
    if (dirX < 0) {
      stepX = -1;
      sideDistX = (x1 - mapX) * deltaDistX;
    } else {
      stepX = 1;
      sideDistX = (mapX + 1.0 - x1) * deltaDistX;
    }
    if (dirY < 0) {
      stepY = -1;
      sideDistY = (y1 - mapY) * deltaDistY;
    } else {
      stepY = 1;
      sideDistY = (mapY + 1.0 - y1) * deltaDistY;
    }

    let steps = 0;
    const maxSteps = Math.ceil(dist * 3) + 4;
    while ((mapX !== targetX || mapY !== targetY) && steps < maxSteps) {
      if (sideDistX < sideDistY) {
        sideDistX += deltaDistX;
        mapX += stepX;
      } else {
        sideDistY += deltaDistY;
        mapY += stepY;
      }
      steps++;
      if (mapX === targetX && mapY === targetY) {
        return !isSolidCell(state, mapX, mapY);
      }
      if (isSolidCell(state, mapX, mapY)) {
        return false;
      }
    }
    return true;
  }

  function showMessage(state, text, duration) {
    state.message.text = text;
    state.message.timer = duration === undefined ? 2.5 : duration;
  }

  function damagePlayer(state, amount) {
    if (state.gameOver || state.levelCleared || amount <= 0) return;
    const p = state.player;
    const absorbed = Math.min(p.armor, Math.floor(amount * 0.5));
    p.armor = Math.max(0, p.armor - absorbed);
    const hpLoss = Math.max(1, amount - absorbed);
    p.hp = Math.max(0, p.hp - hpLoss);
    p.painFlash = 0.35;
    p.facePainTimer = 0.5;
    playSfx('player_hit');

    if (p.hp <= 0) {
      state.gameOver = true;
      playSfx('game_over');
    }
  }

  function damageEnemy(state, enemy, amount) {
    if (!enemy || enemy.dead) return;
    enemy.hp -= amount;
    enemy.alerted = true;
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.dead = true;
      enemy.state = 'dead';
      state.player.kills += 1;
      state.player.totalKills += 1;
      state.player.faceGrinTimer = 0.5;
      playSfx('enemy_die');
    } else {
      enemy.state = 'hurt';
      enemy.hurtTimer = 0.18;
      playSfx('enemy_hit');
    }
  }

  function tryInteract(state) {
    if (state.gameOver || state.levelCleared) return false;
    const CELL = DOOM.Config.CELL;
    const p = state.player;
    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);

    // Sample ahead up to ~1.25 units to find nearest door or exit switch
    const distances = [0.75, 1.1, 1.3];
    let targetGx = -1;
    let targetGy = -1;
    let targetCell = CELL.EMPTY;

    for (let i = 0; i < distances.length; i++) {
      const gx = Math.floor(p.x + cos * distances[i]);
      const gy = Math.floor(p.y + sin * distances[i]);
      if (gx < 0 || gy < 0 || gx >= state.width || gy >= state.height) continue;
      const cell = state.grid[gy][gx];
      if (
        cell === CELL.DOOR ||
        cell === CELL.DOOR_YELLOW ||
        cell === CELL.DOOR_RED ||
        cell === CELL.EXIT
      ) {
        targetGx = gx;
        targetGy = gy;
        targetCell = cell;
        break;
      }
    }

    if (targetCell === CELL.EMPTY) return false;

    if (targetCell === CELL.EXIT) {
      state.levelCleared = true;
      p._totalTime = state.totalTime;
      showMessage(state, '¡NIVEL COMPLETADO!', 3.0);
      playSfx('level_clear');
      return true;
    }

    if (targetCell === CELL.DOOR_YELLOW && !p.keys.yellow) {
      showMessage(state, 'REQUIERE LLAVE AMARILLA');
      playSfx('locked');
      return false;
    }
    if (targetCell === CELL.DOOR_RED && !p.keys.red) {
      showMessage(state, 'REQUIERE LLAVE ROJA');
      playSfx('locked');
      return false;
    }

    const door = state.doors[targetGx + ',' + targetGy];
    if (!door) return false;

    if (door.state === 'closed' || door.state === 'closing') {
      door.state = 'opening';
      playSfx('door');
    } else if (door.state === 'open') {
      door.timer = 4.0;
    }
    return true;
  }

  function switchWeapon(state, weaponId) {
    const p = state.player;
    if (!p.weapons[weaponId] || p.currentWeapon === weaponId) return false;
    p.currentWeapon = weaponId;
    p.weaponCooldown = Math.min(p.weaponCooldown, 0.15);
    return true;
  }

  function castHitscanWallDist(state, x, y, angle, maxDist) {
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const step = 0.05;
    for (let d = step; d <= maxDist; d += step) {
      const gx = Math.floor(x + cos * d);
      const gy = Math.floor(y + sin * d);
      if (isSolidCell(state, gx, gy)) {
        return d;
      }
    }
    return maxDist;
  }

  function fireWeapon(state) {
    if (state.gameOver || state.levelCleared) return false;
    const p = state.player;
    if (p.weaponCooldown > 0) return false;

    let weaponId = p.currentWeapon;
    let weapon = DOOM.Config.WEAPONS[weaponId];
    if (!weapon) {
      weaponId = 'pistol';
      p.currentWeapon = 'pistol';
      weapon = DOOM.Config.WEAPONS.pistol;
    }

    if (weapon.ammoType && (p.ammo[weapon.ammoType] || 0) <= 0) {
      p.currentWeapon = 'pistol';
      weaponId = 'pistol';
      weapon = DOOM.Config.WEAPONS.pistol;
      showMessage(state, 'SIN MUNICIÓN - PISTOLA');
    }

    if (weapon.ammoType) {
      p.ammo[weapon.ammoType] = Math.max(0, (p.ammo[weapon.ammoType] || 0) - 1);
    }

    p.weaponCooldown = weapon.cooldown;
    p.fireAnimTimer = Math.min(0.14, weapon.cooldown * 0.65);
    p.shotsFired += 1;
    playSfx(weaponId);

    // Alert nearby enemies to gunshot noise
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (!e.dead && !e.alerted && Math.hypot(e.x - p.x, e.y - p.y) <= 8.0) {
        e.alerted = true;
        if (e.state === 'idle') e.state = 'chase';
      }
    }

    if (weaponId === 'plasma') {
      const speed = weapon.projectileSpeed || 11;
      const cos = Math.cos(p.angle);
      const sin = Math.sin(p.angle);
      state.projectiles.push({
        owner: 'player',
        type: 'plasma',
        x: p.x + cos * 0.3,
        y: p.y + sin * 0.3,
        vx: cos * speed,
        vy: sin * speed,
        damage: weapon.damage,
        radius: 0.18,
        life: 4.0
      });
      return true;
    }

    // Hitscan (pistol / shotgun)
    const pellets = weapon.pellets || 1;
    const spread = weapon.spread || 0;
    let hitAny = false;

    for (let k = 0; k < pellets; k++) {
      const rayAngle = p.angle + (Math.random() - 0.5) * spread;
      const cos = Math.cos(rayAngle);
      const sin = Math.sin(rayAngle);
      const wallDist = castHitscanWallDist(state, p.x, p.y, rayAngle, 24);

      let bestEnemy = null;
      let bestDist = wallDist;

      for (let i = 0; i < state.enemies.length; i++) {
        const e = state.enemies[i];
        if (e.dead) continue;
        const dx = e.x - p.x;
        const dy = e.y - p.y;
        const proj = dx * cos + dy * sin;
        if (proj <= 0 || proj >= bestDist) continue;
        const perp = Math.abs(dx * -sin + dy * cos);
        if (perp <= (e.radius || 0.35) + 0.08) {
          bestDist = proj;
          bestEnemy = e;
        }
      }

      if (bestEnemy) {
        damageEnemy(state, bestEnemy, weapon.damage);
        hitAny = true;
      }
    }

    if (hitAny) {
      p.shotsHit += 1;
    }
    return true;
  }

  function isCellOccupied(state, gx, gy) {
    const p = state.player;
    const pr = DOOM.Config.PLAYER.radius;
    if (
      p.x + pr > gx &&
      p.x - pr < gx + 1 &&
      p.y + pr > gy &&
      p.y - pr < gy + 1
    ) {
      return true;
    }
    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;
      const er = e.radius || 0.32;
      if (
        e.x + er > gx &&
        e.x - er < gx + 1 &&
        e.y + er > gy &&
        e.y - er < gy + 1
      ) {
        return true;
      }
    }
    return false;
  }

  function updateDoors(state, dt) {
    const doorSpeed = 1.6;
    for (const key in state.doors) {
      const door = state.doors[key];
      if (door.state === 'opening') {
        door.openAmount += dt * doorSpeed;
        if (door.openAmount >= 1) {
          door.openAmount = 1;
          door.state = 'open';
          door.timer = 4.0;
        }
      } else if (door.state === 'open') {
        door.timer -= dt;
        if (door.timer <= 0) {
          if (isCellOccupied(state, door.x, door.y)) {
            door.timer = 0.5;
          } else {
            door.state = 'closing';
            playSfx('door');
          }
        }
      } else if (door.state === 'closing') {
        if (isCellOccupied(state, door.x, door.y)) {
          door.state = 'opening';
          playSfx('door');
        } else {
          door.openAmount -= dt * doorSpeed;
          if (door.openAmount <= 0) {
            door.openAmount = 0;
            door.state = 'closed';
          }
        }
      }
    }
  }

  function updatePickups(state) {
    const p = state.player;
    const cfg = DOOM.Config.PLAYER;
    for (let i = 0; i < state.items.length; i++) {
      const item = state.items[i];
      if (item.collected) continue;
      if (Math.hypot(item.x - p.x, item.y - p.y) > 0.58) continue;

      let picked = false;
      let isKey = false;

      switch (item.type) {
        case 'medkit':
          if (p.hp < cfg.maxHp) {
            p.hp = Math.min(cfg.maxHp, p.hp + 25);
            showMessage(state, 'BOTIQUÍN +25 SALUD');
            picked = true;
          }
          break;
        case 'armor':
          if (p.armor < cfg.maxArmor) {
            p.armor = Math.min(cfg.maxArmor, p.armor + 25);
            showMessage(state, 'ARMADURA +25%');
            picked = true;
          }
          break;
        case 'shells':
          if (p.ammo.shells < cfg.maxShells) {
            p.ammo.shells = Math.min(cfg.maxShells, p.ammo.shells + 8);
            showMessage(state, '+8 CARTUCHOS');
            picked = true;
          }
          break;
        case 'cells':
          if (p.ammo.cells < cfg.maxCells) {
            p.ammo.cells = Math.min(cfg.maxCells, p.ammo.cells + 25);
            showMessage(state, '+25 CELDAS DE PLASMA');
            picked = true;
          }
          break;
        case 'shotgun':
          p.weapons.shotgun = true;
          p.ammo.shells = Math.min(cfg.maxShells, p.ammo.shells + 8);
          p.currentWeapon = 'shotgun';
          showMessage(state, 'ESCOPETA OBTENIDA');
          picked = true;
          break;
        case 'plasma':
          p.weapons.plasma = true;
          p.ammo.cells = Math.min(cfg.maxCells, p.ammo.cells + 30);
          p.currentWeapon = 'plasma';
          showMessage(state, 'RIFLE DE PLASMA OBTENIDO');
          picked = true;
          break;
        case 'key_yellow':
          p.keys.yellow = true;
          showMessage(state, 'LLAVE AMARILLA OBTENIDA');
          picked = true;
          isKey = true;
          break;
        case 'key_red':
          p.keys.red = true;
          showMessage(state, 'LLAVE ROJA OBTENIDA');
          picked = true;
          isKey = true;
          break;
      }

      if (picked) {
        item.collected = true;
        p.pickupFlash = 0.25;
        p.faceGrinTimer = 0.4;
        playSfx(isKey ? 'key' : 'pickup');
      }
    }
  }

  function updateProjectiles(state, dt) {
    const p = state.player;
    const pRadius = DOOM.Config.PLAYER.radius;

    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const proj = state.projectiles[i];
      proj.life -= dt;
      proj.x += proj.vx * dt;
      proj.y += proj.vy * dt;

      if (proj.life <= 0 || isSolidCell(state, Math.floor(proj.x), Math.floor(proj.y))) {
        state.projectiles.splice(i, 1);
        continue;
      }

      if (proj.owner === 'player') {
        let hit = false;
        for (let j = 0; j < state.enemies.length; j++) {
          const e = state.enemies[j];
          if (e.dead) continue;
          if (Math.hypot(e.x - proj.x, e.y - proj.y) < (e.radius || 0.35) + proj.radius) {
            damageEnemy(state, e, proj.damage);
            p.shotsHit += 1;
            hit = true;
            break;
          }
        }
        if (hit) {
          state.projectiles.splice(i, 1);
        }
      } else {
        if (Math.hypot(p.x - proj.x, p.y - proj.y) < pRadius + proj.radius) {
          damagePlayer(state, proj.damage);
          state.projectiles.splice(i, 1);
        }
      }
    }
  }

  function update(state, input, dt) {
    if (!state || state.gameOver || state.levelCleared) return;

    state.levelTime += dt;
    state.totalTime += dt;
    if (state.message.timer > 0) {
      state.message.timer = Math.max(0, state.message.timer - dt);
    }

    const p = state.player;
    p.weaponCooldown = Math.max(0, p.weaponCooldown - dt);
    p.fireAnimTimer = Math.max(0, p.fireAnimTimer - dt);
    p.painFlash = Math.max(0, p.painFlash - dt);
    p.pickupFlash = Math.max(0, p.pickupFlash - dt);
    p.facePainTimer = Math.max(0, p.facePainTimer - dt);
    p.faceGrinTimer = Math.max(0, p.faceGrinTimer - dt);

    const cfg = DOOM.Config.PLAYER;
    const inp = input || {};

    if (inp.turnLeft) p.angle -= cfg.rotSpeed * dt;
    if (inp.turnRight) p.angle += cfg.rotSpeed * dt;
    if (inp.mouseDeltaX) p.angle += inp.mouseDeltaX * 0.0025;

    const cos = Math.cos(p.angle);
    const sin = Math.sin(p.angle);
    let moveX = 0;
    let moveY = 0;
    if (inp.forward) {
      moveX += cos;
      moveY += sin;
    }
    if (inp.backward) {
      moveX -= cos;
      moveY -= sin;
    }
    if (inp.strafeLeft) {
      moveX += sin;
      moveY -= cos;
    }
    if (inp.strafeRight) {
      moveX -= sin;
      moveY += cos;
    }

    const moveLen = Math.hypot(moveX, moveY);
    if (moveLen > 0) {
      const speed = inp.run ? cfg.runSpeed : cfg.walkSpeed;
      const stepX = (moveX / moveLen) * speed * dt;
      const stepY = (moveY / moveLen) * speed * dt;
      if (canMoveTo(state, p.x + stepX, p.y, cfg.radius)) {
        p.x += stepX;
      }
      if (canMoveTo(state, p.x, p.y + stepY, cfg.radius)) {
        p.y += stepY;
      }
      p.bobPhase += dt * (inp.run ? 14 : 10);
      p.bobAmount = Math.min(1, p.bobAmount + dt * 6);
    } else {
      p.bobAmount = Math.max(0, p.bobAmount - dt * 8);
    }

    if (inp.fire) {
      fireWeapon(state);
    }

    updateDoors(state, dt);
    updatePickups(state);
    updateProjectiles(state, dt);

    if (DOOM.AI && typeof DOOM.AI.update === 'function') {
      DOOM.AI.update(state, dt);
    }
  }

  DOOM.World = {
    createLevelState,
    isSolidCell,
    canMoveTo,
    hasLineOfSight,
    showMessage,
    damagePlayer,
    damageEnemy,
    tryInteract,
    switchWeapon,
    fireWeapon,
    update
  };
})();
