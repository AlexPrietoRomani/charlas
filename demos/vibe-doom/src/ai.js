(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  function playSfx(name) {
    if (DOOM.AudioFX && typeof DOOM.AudioFX.play === 'function') {
      DOOM.AudioFX.play(name);
    }
  }

  function update(state, dt) {
    if (!state || state.gameOver || state.levelCleared) return;
    const p = state.player;
    const pRadius = DOOM.Config.PLAYER.radius;

    for (let i = 0; i < state.enemies.length; i++) {
      const e = state.enemies[i];
      if (e.dead) continue;

      e.attackTimer = Math.max(0, e.attackTimer - dt);
      e.attackAnimTimer = Math.max(0, e.attackAnimTimer - dt);

      if (e.hurtTimer > 0) {
        e.hurtTimer = Math.max(0, e.hurtTimer - dt);
        if (e.hurtTimer === 0 && !e.dead) {
          e.state = 'chase';
        }
        continue;
      }

      const dx = p.x - e.x;
      const dy = p.y - e.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) continue;

      const canSee =
        dist <= 14.0 && DOOM.World.hasLineOfSight(state, e.x, e.y, p.x, p.y);

      if (!e.alerted) {
        if (canSee || dist <= 3.0) {
          e.alerted = true;
          e.state = 'chase';
          playSfx('enemy_alert');
        } else {
          continue;
        }
      }

      if (canSee && dist <= e.attackRange && e.attackTimer <= 0) {
        e.state = 'attack';
        e.attackTimer = e.attackCooldown;
        e.attackAnimTimer = 0.25;

        if (e.isHitscan) {
          if (Math.random() < 0.78) {
            const variance = Math.floor(Math.random() * 5) - 2; // -2..+2 => 6..10 for zombie
            DOOM.World.damagePlayer(state, Math.max(1, e.damage + variance));
          }
        } else {
          const dirX = dx / dist;
          const dirY = dy / dist;
          const speed = e.projSpeed || 5.2;
          state.projectiles.push({
            owner: 'enemy',
            type: e.projType || 'fireball',
            x: e.x + dirX * (e.radius + 0.15),
            y: e.y + dirY * (e.radius + 0.15),
            vx: dirX * speed,
            vy: dirY * speed,
            damage: e.damage,
            radius: 0.16,
            life: 4.0
          });
        }
        continue;
      }

      const minSep = e.radius + pRadius + 0.45;
      if (dist > minSep && e.attackAnimTimer <= 0.08) {
        e.state = 'chase';
        const step = e.speed * dt;
        const moveX = (dx / dist) * step;
        const moveY = (dy / dist) * step;
        const playerMinDist = e.radius + pRadius;

        const nextX = e.x + moveX;
        if (
          DOOM.World.canMoveTo(state, nextX, e.y, e.radius) &&
          Math.hypot(nextX - p.x, e.y - p.y) >= playerMinDist
        ) {
          e.x = nextX;
        }

        const nextY = e.y + moveY;
        if (
          DOOM.World.canMoveTo(state, e.x, nextY, e.radius) &&
          Math.hypot(e.x - p.x, nextY - p.y) >= playerMinDist
        ) {
          e.y = nextY;
        }

        e.bobPhase += dt * 6;
      }
    }
  }

  DOOM.AI = {
    update
  };
})();
