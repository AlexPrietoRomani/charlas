(function () {
  const DOOM = (globalThis.DOOM = globalThis.DOOM || {});

  const Input = {
    keys: {},
    mouseDown: false,
    callbacks: {},
    state: {
      forward: false,
      backward: false,
      strafeLeft: false,
      strafeRight: false,
      turnLeft: false,
      turnRight: false,
      run: false,
      fire: false,
      mouseDeltaX: 0,
    },

    _syncState() {
      const k = this.keys;
      const s = this.state;
      s.forward = !!(k['KeyW'] || k['ArrowUp']);
      s.backward = !!(k['KeyS'] || k['ArrowDown']);
      s.strafeLeft = !!k['KeyA'];
      s.strafeRight = !!k['KeyD'];
      s.turnLeft = !!k['ArrowLeft'];
      s.turnRight = !!k['ArrowRight'];
      s.run = !!(k['ShiftLeft'] || k['ShiftRight']);
      s.fire = !!(this.mouseDown || k['KeyF'] || k['ControlLeft'] || k['ControlRight']);
    },

    clear() {
      this.keys = {};
      this.mouseDown = false;
      this.state.mouseDeltaX = 0;
      this._syncState();
    },

    consumeMouseDelta() {
      const d = this.state.mouseDeltaX;
      this.state.mouseDeltaX = 0;
      return d;
    },

    getState() {
      return this.state;
    },

    init(canvas, callbacks) {
      this.callbacks = callbacks || {};
      this.clear();

      const onKeyDown = (e) => {
        const code = e.code || '';
        const cb = this.callbacks;

        if (code === 'Tab') {
          if (e.preventDefault) e.preventDefault();
          if (!e.repeat && cb.onToggleMinimap) cb.onToggleMinimap();
          return;
        }
        if (code === 'Space') {
          if (e.preventDefault) e.preventDefault();
          if (!e.repeat && cb.onInteract) cb.onInteract();
          return;
        }
        if (code === 'KeyE') {
          if (!e.repeat && cb.onInteract) cb.onInteract();
          return;
        }
        if (code === 'KeyM') {
          if (!e.repeat && cb.onToggleMute) cb.onToggleMute();
          return;
        }
        if (code === 'KeyP' || code === 'Escape') {
          if (!e.repeat && cb.onTogglePause) cb.onTogglePause();
          return;
        }
        if (code === 'Enter') {
          if (!e.repeat && cb.onConfirm) cb.onConfirm();
          return;
        }
        if (code === 'KeyR') {
          if (!e.repeat && cb.onRestart) cb.onRestart();
          return;
        }
        if (code === 'Digit1') {
          if (!e.repeat && cb.onSwitchWeapon) cb.onSwitchWeapon('pistol');
          return;
        }
        if (code === 'Digit2') {
          if (!e.repeat && cb.onSwitchWeapon) cb.onSwitchWeapon('shotgun');
          return;
        }
        if (code === 'Digit3') {
          if (!e.repeat && cb.onSwitchWeapon) cb.onSwitchWeapon('plasma');
          return;
        }

        if (code === 'ArrowUp' || code === 'ArrowDown' || code === 'ArrowLeft' || code === 'ArrowRight') {
          if (e.preventDefault) e.preventDefault();
        }

        this.keys[code] = true;
        this._syncState();
      };

      const onKeyUp = (e) => {
        const code = e.code || '';
        delete this.keys[code];
        this._syncState();
      };

      const onMouseDown = (e) => {
        if (e.button !== 0) return;
        if (this.callbacks.onCanvasClick) this.callbacks.onCanvasClick();
        this.mouseDown = true;
        this._syncState();

        try {
          if (canvas && canvas.requestPointerLock) {
            const res = canvas.requestPointerLock();
            if (res && typeof res.catch === 'function') {
              res.catch(function () {});
            }
          }
        } catch (_) {}
      };

      const onMouseUp = (e) => {
        if (e.button === 0) {
          this.mouseDown = false;
          this._syncState();
        }
      };

      const onMouseMove = (e) => {
        if (typeof document !== 'undefined' && document.pointerLockElement === canvas) {
          this.state.mouseDeltaX += e.movementX || 0;
        }
      };

      const onWheel = (e) => {
        if (e.preventDefault) e.preventDefault();
        if (this.callbacks.onWheelWeapon) {
          this.callbacks.onWheelWeapon(e.deltaY > 0 ? 1 : -1);
        }
      };

      const onBlur = () => {
        this.clear();
      };

      if (typeof window !== 'undefined' && window.addEventListener) {
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('blur', onBlur);
      }
      if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('mousemove', onMouseMove);
      }
      if (canvas && canvas.addEventListener) {
        canvas.addEventListener('mousedown', onMouseDown);
        canvas.addEventListener('wheel', onWheel, { passive: false });
      }
    },
  };

  DOOM.Input = Input;
})();
