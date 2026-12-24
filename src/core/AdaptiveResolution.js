// Picks the sharpest resolution a phone can draw smoothly.
//
// Starts at START, tries MAX once frames are steady, and drops a step whenever they are
// slow. A level that proved too slow is not tried again, so it settles instead of flickering
// between two. If dropping does not help, something other than the GPU sets the pace (for
// example iOS Low Power Mode, which limits pages to 30 fps), so sharpness is restored.

const LEVELS       = [1.0, 1.25, 1.5, 1.75, 2.0]; // device pixel ratios
const START        = 1.5;
const MAX_PIXELS   = 2.5e6;  // keeps tablets from drawing far more than phones
const WINDOW       = 90;     // frames per decision
const TRIM         = 0.1;    // share of slowest frames ignored: one-off hitches, not GPU load
const SLOW_MS      = 21;     // under ~48 fps
const SMOOTH_MS    = 18;     // ~60 fps or better
const SMOOTH_COUNT = 3;      // smooth windows in a row before going sharper
const HELPED       = 0.85;   // frame time must fall below this share to count as an improvement
const GAP_MS       = 250;    // longer gaps are pauses (hidden tab), not frames

export class AdaptiveResolution {
  constructor({ devicePixelRatio = 1, onChange }) {
    this.onChange = onChange;
    this._levels = LEVELS.filter(l => l < devicePixelRatio);
    if (devicePixelRatio <= LEVELS[LEVELS.length - 1]) this._levels.push(devicePixelRatio);
    this._ceiling = this._levels.length - 1;
    this._index = Math.max(0, this._levels.filter(l => l <= START).length - 1);
    this._slowFrom = null; // { index, ms } where the current run of drops began
    this._locked = false;
    this._last = null;
    this._reset();
  }

  /** Pixel ratio to use for a canvas of this CSS size. */
  ratioFor(width, height) {
    const limit = Math.sqrt(MAX_PIXELS / Math.max(1, width * height));
    return Math.min(this._levels[this._index], Math.max(1, limit));
  }

  /** Call once per frame. `busy` = rooms are still loading, so slow frames prove nothing lasting. */
  tick(now, busy = false) {
    const ms = this._last === null ? Infinity : now - this._last;
    this._last = now;
    if (this._locked) return;
    if (ms > GAP_MS) return this._reset();
    if (busy) this._busy = true;
    this._frames.push(ms);
    if (this._frames.length < WINDOW) return;

    const sorted = this._frames.sort((a, b) => a - b).slice(0, Math.floor(WINDOW * (1 - TRIM)));
    const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const wasBusy = this._busy;
    const smooth = this._smooth;
    this._reset();

    if (avg > SLOW_MS) this._onSlow(avg, wasBusy);
    else {
      this._slowFrom = null;
      if (avg < SMOOTH_MS && !wasBusy) {
        this._smooth = smooth + 1;
        if (this._smooth >= SMOOTH_COUNT && this._index < this._ceiling) this._set(this._index + 1);
      }
    }
  }

  _onSlow(avg, wasBusy) {
    if (wasBusy) {
      // Help out for now, but judge the phone only once loading has finished.
      if (this._index > 0) this._set(this._index - 1);
      return;
    }
    this._slowFrom ??= { index: this._index, ms: avg };
    if (this._index > 0) {
      this._ceiling = this._index - 1;
      this._set(this._index - 1);
    } else if (this._slowFrom.index > 0 && avg > this._slowFrom.ms * HELPED) {
      this._locked = true;
      this._set(this._slowFrom.index);
    }
  }

  _set(index) {
    this._index = index;
    this._reset();
    this.onChange?.();
  }

  _reset() {
    this._frames = [];
    this._busy = false;
    this._smooth = 0;
  }
}
