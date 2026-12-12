(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  const WEAPON_ORDER = ['pistol', 'shotgun', 'plasma'];

  const Game = {
    appMode: 'TITLE',
    showMinimap: true,
    state: null,
    canvas: null,
    _lastTime: 0,
    _rafId: null,

    startLevel(levelIndex, prevPlayer) {
      this.state = DOOM.World.createLevelState(levelIndex, prevPlayer || null);
      this.appMode = 'PLAYING';
      DOOM.Input.clear();
    },

    _cycleWeapon(dir) {
      if (!this.state || !this.state.player) return;
      const p = this.state.player;
      const owned = WEAPON_ORDER.filter(function (w) {
        return p.weapons && p.weapons[w];
      });
      if (owned.length <= 1) return;
      const idx = owned.indexOf(p.currentWeapon);
      const nextIdx = (idx + dir + owned.length) % owned.length;
      DOOM.World.switchWeapon(this.state, owned[nextIdx]);
    },

    _unlockAudio() {
      if (DOOM.AudioFX && typeof DOOM.AudioFX.unlock === 'function') {
        DOOM.AudioFX.unlock();
      }
    },

    init(canvas) {
      this.canvas = canvas;
      if (DOOM.Assets && typeof DOOM.Assets.init === 'function') {
        DOOM.Assets.init();
      }
      if (DOOM.Renderer && typeof DOOM.Renderer.init === 'function') {
        DOOM.Renderer.init(canvas);
      }
      if (DOOM.World && typeof DOOM.World.createLevelState === 'function') {
        this.state = DOOM.World.createLevelState(0, null);
      }
      this.appMode = 'TITLE';
      this.showMinimap = true;

      const self = this;
      if (DOOM.Input && typeof DOOM.Input.init === 'function') {
        DOOM.Input.init(canvas, {
          onConfirm: function () {
            self._unlockAudio();
            if (self.appMode === 'TITLE') {
              self.startLevel(0, null);
            } else if (self.appMode === 'LEVEL_CLEAR') {
              const nextIdx = self.state.levelIndex + 1;
              if (nextIdx < DOOM.Levels.length) {
                self.startLevel(nextIdx, self.state.player);
              } else {
                self.appMode = 'VICTORY';
              }
            } else if (self.appMode === 'GAME_OVER') {
              self.startLevel(self.state ? self.state.levelIndex : 0, null);
            } else if (self.appMode === 'VICTORY') {
              self.startLevel(0, null);
            }
          },
          onCanvasClick: function () {
            self._unlockAudio();
            if (self.appMode === 'TITLE') {
              self.startLevel(0, null);
            } else if (self.appMode === 'LEVEL_CLEAR') {
              const nextIdx = self.state.levelIndex + 1;
              if (nextIdx < DOOM.Levels.length) {
                self.startLevel(nextIdx, self.state.player);
              } else {
                self.appMode = 'VICTORY';
              }
            } else if (self.appMode === 'VICTORY') {
              self.startLevel(0, null);
            }
          },
          onRestart: function () {
            if (self.appMode === 'GAME_OVER') {
              self._unlockAudio();
              self.startLevel(self.state ? self.state.levelIndex : 0, null);
            }
          },
          onTogglePause: function () {
            if (self.appMode === 'PLAYING') {
              self.appMode = 'PAUSED';
              DOOM.Input.clear();
            } else if (self.appMode === 'PAUSED') {
              self.appMode = 'PLAYING';
            }
          },
          onToggleMinimap: function () {
            self.showMinimap = !self.showMinimap;
          },
          onToggleMute: function () {
            if (DOOM.AudioFX && typeof DOOM.AudioFX.toggleMute === 'function') {
              DOOM.AudioFX.toggleMute();
            }
          },
          onInteract: function () {
            if (self.appMode === 'PLAYING' && self.state) {
              DOOM.World.tryInteract(self.state);
            } else if (self.appMode === 'LEVEL_CLEAR') {
              const nextIdx = self.state.levelIndex + 1;
              if (nextIdx < DOOM.Levels.length) {
                self.startLevel(nextIdx, self.state.player);
              } else {
                self.appMode = 'VICTORY';
              }
            }
          },
          onSwitchWeapon: function (weaponId) {
            if (self.appMode === 'PLAYING' && self.state) {
              DOOM.World.switchWeapon(self.state, weaponId);
            }
          },
          onWheelWeapon: function (dir) {
            if (self.appMode === 'PLAYING') {
              self._cycleWeapon(dir);
            }
          },
        });
      }

      this._lastTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const raf =
        typeof requestAnimationFrame === 'function'
          ? requestAnimationFrame
          : function (fn) {
              return setTimeout(function () {
                fn(Date.now());
              }, 16);
            };

      const loop = function (now) {
        self.step(now);
        self._rafId = raf(loop);
      };
      this._rafId = raf(loop);
    },

    step(now) {
      const dt = Math.min(Math.max((now - this._lastTime) / 1000, 0), 0.05);
      this._lastTime = now;

      if (this.appMode === 'PLAYING' && this.state) {
        const inputState = DOOM.Input.getState();
        const mouseDeltaX = DOOM.Input.consumeMouseDelta();
        const frameInput = {
          forward: inputState.forward,
          backward: inputState.backward,
          strafeLeft: inputState.strafeLeft,
          strafeRight: inputState.strafeRight,
          turnLeft: inputState.turnLeft,
          turnRight: inputState.turnRight,
          run: inputState.run,
          fire: inputState.fire,
          mouseDeltaX: mouseDeltaX,
        };
        DOOM.World.update(this.state, frameInput, dt);

        if (this.state.gameOver) {
          this.appMode = 'GAME_OVER';
          DOOM.Input.clear();
        } else if (this.state.levelCleared) {
          if (this.state.levelIndex >= DOOM.Levels.length - 1) {
            this.appMode = 'VICTORY';
          } else {
            this.appMode = 'LEVEL_CLEAR';
          }
          DOOM.Input.clear();
        }
      }

      if (DOOM.Renderer && typeof DOOM.Renderer.render === 'function') {
        DOOM.Renderer.render(this.state, this.appMode, this.showMinimap);
      }
    },
  };

  DOOM.Game = Game;

  function boot() {
    if (typeof document === 'undefined') return;
    const canvas = document.getElementById('game');
    if (canvas) {
      Game.init(canvas);
    }
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading' && document.addEventListener) {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})();
