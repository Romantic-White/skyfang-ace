import type { GameModeState, JetId } from '../types';
import { assetManager } from './assets';
import { audio } from './audio';
import { PLAYFIELD_W } from './combatTypes';

export interface InputControllerHost {
  getMode: () => GameModeState;
  toLogical: (clientX: number, clientY: number) => { x: number; y: number };
  onBarrelRoll: () => void;
  onMissileSalvo: () => void;
  onOverdrive: () => void;
  onTogglePause: () => void;
  onToggleAutoSalvo: () => void;
  onAirdropPick: (index: number) => void;
  onAirdropReroll: () => void;
  onTouchDelta: (dx: number, dy: number) => void;
}

/**
 * Encapsulates keyboard, pointer, and relative touch input along with
 * smooth player kinematics & wingtip contrail tracking.
 */
export class CombatInputController {
  private keys = new Set<string>();
  private pointerActive = false;
  private pointerTargetX = PLAYFIELD_W / 2;
  private pointerTargetY = 672;
  private touchDragging = false;
  private activeTouchId: number | null = null;
  private touchLastX = 0;
  private touchLastY = 0;
  private abort = new AbortController();

  constructor(canvas: HTMLCanvasElement, host: InputControllerHost) {
    const { signal } = this.abort;

    window.addEventListener(
      'keydown',
      (e) => {
        const code = e.code;
        this.keys.add(code);

        const mode = host.getMode();
        if (mode === 'airdrop') {
          const digit = Number(e.key);
          if (digit >= 1 && digit <= 6) {
            host.onAirdropPick(digit - 1);
            return;
          }
          if (code === 'KeyR') {
            host.onAirdropReroll();
          }
          return;
        }

        if (code === 'Escape' || code === 'KeyP') {
          if (mode === 'playing' || mode === 'paused') {
            host.onTogglePause();
          }
          return;
        }

        if (mode !== 'playing') return;

        if (code === 'Space' || code === 'ShiftLeft' || code === 'ShiftRight') {
          e.preventDefault();
          host.onBarrelRoll();
        } else if (code === 'KeyJ' || code === 'KeyK') {
          e.preventDefault();
          host.onMissileSalvo();
        } else if (code === 'KeyE' || code === 'KeyQ') {
          e.preventDefault();
          host.onOverdrive();
        } else if (code === 'KeyM') {
          host.onToggleAutoSalvo();
        }
      },
      { signal },
    );

    window.addEventListener(
      'keyup',
      (e) => {
        this.keys.delete(e.code);
      },
      { signal },
    );

    canvas.addEventListener(
      'mousemove',
      (e) => {
        if (host.getMode() !== 'playing' || this.touchDragging) return;
        const pos = host.toLogical(e.clientX, e.clientY);
        this.pointerActive = true;
        this.pointerTargetX = pos.x;
        this.pointerTargetY = pos.y;
      },
      { signal },
    );

    canvas.addEventListener(
      'mouseleave',
      () => {
        this.pointerActive = false;
      },
      { signal },
    );

    canvas.addEventListener(
      'contextmenu',
      (e) => {
        e.preventDefault();
        if (host.getMode() === 'playing') {
          host.onMissileSalvo();
        }
      },
      { signal },
    );

    canvas.addEventListener(
      'mousedown',
      (e) => {
        audio.unlock();
        if (host.getMode() !== 'playing') return;
        if (e.button === 2) {
          host.onMissileSalvo();
        } else if (e.button === 0) {
          const pos = host.toLogical(e.clientX, e.clientY);
          this.pointerActive = true;
          this.pointerTargetX = pos.x;
          this.pointerTargetY = pos.y;
        }
      },
      { signal },
    );

    canvas.addEventListener(
      'touchstart',
      (e) => {
        audio.unlock();
        if (host.getMode() !== 'playing') return;
        if (this.activeTouchId === null && e.changedTouches.length > 0) {
          const t = e.changedTouches[0];
          this.activeTouchId = t.identifier;
          this.touchDragging = true;
          this.pointerActive = false;
          const pos = host.toLogical(t.clientX, t.clientY);
          this.touchLastX = pos.x;
          this.touchLastY = pos.y;
        }
      },
      { passive: true, signal },
    );

    canvas.addEventListener(
      'touchmove',
      (e) => {
        if (!this.touchDragging || host.getMode() !== 'playing') return;
        for (let i = 0; i < e.changedTouches.length; i++) {
          const t = e.changedTouches[i];
          if (t.identifier === this.activeTouchId) {
            e.preventDefault();
            const pos = host.toLogical(t.clientX, t.clientY);
            const dx = pos.x - this.touchLastX;
            const dy = pos.y - this.touchLastY;
            this.touchLastX = pos.x;
            this.touchLastY = pos.y;
            host.onTouchDelta(dx, dy);
            break;
          }
        }
      },
      { passive: false, signal },
    );

    const endTouch = (e: TouchEvent) => {
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.activeTouchId) {
          this.activeTouchId = null;
          this.touchDragging = false;
          break;
        }
      }
    };
    canvas.addEventListener('touchend', endTouch, { passive: true, signal });
    canvas.addEventListener('touchcancel', endTouch, { passive: true, signal });
  }

  public destroy(): void {
    this.abort.abort();
  }

  public resetTarget(x: number, y: number): void {
    this.pointerTargetX = x;
    this.pointerTargetY = y;
    this.pointerActive = false;
  }

  public stepMovement(
    dt: number,
    worldH: number,
    jetId: JetId,
    moveSpeed: number,
    overdriveActive: boolean,
    state: {
      px: number;
      py: number;
      pvx: number;
      pvy: number;
      bankAngle: number;
      contrailLeft: Array<{ x: number; y: number; alpha: number }>;
      contrailRight: Array<{ x: number; y: number; alpha: number }>;
    },
  ): void {
    let kx = 0;
    let ky = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) kx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) kx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) ky -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) ky += 1;

    const speed = moveSpeed * (overdriveActive ? 1.15 : 1);

    if (kx !== 0 || ky !== 0) {
      this.pointerActive = false;
      const len = Math.hypot(kx, ky) || 1;
      state.pvx = (kx / len) * speed;
      state.pvy = (ky / len) * speed;
      state.px += state.pvx * dt;
      state.py += state.pvy * dt;
    } else if (this.pointerActive && !this.touchDragging) {
      const dx = this.pointerTargetX - state.px;
      const dy = this.pointerTargetY - state.py;
      const dist = Math.hypot(dx, dy);
      if (dist > 2) {
        const step = Math.min(dist, speed * 1.45 * dt);
        state.pvx = (dx / dist) * (step / Math.max(0.001, dt));
        state.pvy = (dy / dist) * (step / Math.max(0.001, dt));
        state.px += (dx / dist) * step;
        state.py += (dy / dist) * step;
      } else {
        state.pvx *= 0.8;
        state.pvy *= 0.8;
      }
    } else if (!this.touchDragging) {
      state.pvx *= 0.78;
      state.pvy *= 0.78;
    }

    state.px = Math.max(28, Math.min(PLAYFIELD_W - 28, state.px));
    state.py = Math.max(66, Math.min(worldH - 44, state.py));

    const targetBank = Math.max(-1, Math.min(1, state.pvx / 280));
    state.bankAngle += (targetBank - state.bankAngle) * Math.min(1, dt * 11);

    const { w: drawW, h: drawH } = assetManager.getJetDrawSize(jetId, 68);
    const bankShrink = 1 - Math.abs(state.bankAngle) * 0.2;
    const tipX = drawW * 0.48 * bankShrink;
    const tipY = jetId === 'b21' ? drawH * 0.22 : drawH * 0.26;
    state.contrailLeft.push({ x: state.px - tipX, y: state.py + tipY, alpha: 0.38 });
    state.contrailRight.push({ x: state.px + tipX, y: state.py + tipY, alpha: 0.38 });

    for (const trail of [state.contrailLeft, state.contrailRight]) {
      for (const pt of trail) {
        pt.y += 195 * dt;
        pt.alpha -= dt * 1.3;
      }
      while (trail.length > 0 && (trail[0].alpha <= 0 || trail.length > 22)) {
        trail.shift();
      }
    }
  }
}
