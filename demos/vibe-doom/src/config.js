(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  DOOM.Config = {
    WIDTH: 480,
    HEIGHT: 300,
    VIEW_HEIGHT: 256,
    HUD_HEIGHT: 44,
    TEX_SIZE: 64,
    FOV: 0.66,

    CELL: {
      EMPTY: 0,
      WALL_METAL: 1,
      WALL_STONE: 2,
      WALL_HELL: 3,
      DOOR: 4,
      DOOR_YELLOW: 5,
      DOOR_RED: 6,
      EXIT: 7,
    },

    WEAPONS: {
      pistol: {
        key: 1,
        name: 'PISTOLA',
        damage: 20,
        cooldown: 0.32,
        ammoType: null,
        spread: 0.02,
        pellets: 1,
      },
      shotgun: {
        key: 2,
        name: 'ESCOPETA',
        damage: 14,
        cooldown: 0.75,
        ammoType: 'shells',
        spread: 0.12,
        pellets: 5,
      },
      plasma: {
        key: 3,
        name: 'PLASMA',
        damage: 28,
        cooldown: 0.14,
        ammoType: 'cells',
        projectileSpeed: 11,
      },
    },

    ENEMY_TYPES: {
      zombie: {
        hp: 45,
        speed: 1.6,
        attackRange: 7.5,
        attackCooldown: 1.4,
        damage: 8,
        isHitscan: true,
        radius: 0.32,
        score: 100,
      },
      imp: {
        hp: 75,
        speed: 2.0,
        attackRange: 9.0,
        attackCooldown: 1.6,
        damage: 12,
        isHitscan: false,
        projSpeed: 5.2,
        projType: 'fireball',
        radius: 0.34,
        score: 200,
      },
      baron: {
        hp: 180,
        speed: 1.5,
        attackRange: 10.0,
        attackCooldown: 1.3,
        damage: 20,
        isHitscan: false,
        projSpeed: 6.5,
        projType: 'hellball',
        radius: 0.4,
        score: 500,
      },
    },

    PLAYER: {
      radius: 0.22,
      walkSpeed: 3.0,
      runSpeed: 4.8,
      rotSpeed: 2.4,
      maxHp: 100,
      maxArmor: 100,
      maxShells: 50,
      maxCells: 100,
    },
  };
})();
