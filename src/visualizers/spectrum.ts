/** Heat palette for the spectrogram waterfall: charcoal -> indigo -> cyan -> amber -> white. */
const HEAT_STOPS: readonly (readonly [number, number, number])[] = [
  [8, 10, 16],
  [22, 26, 52],
  [10, 74, 110],
  [6, 182, 212],
  [245, 158, 11],
  [255, 248, 220],
];

function heatColor(t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (HEAT_STOPS.length - 1);
  const index = Math.min(HEAT_STOPS.length - 2, Math.floor(scaled));
  const frac = scaled - index;
  const a = HEAT_STOPS[index];
  const b = HEAT_STOPS[index + 1];
  const r = Math.round(a[0] + (b[0] - a[0]) * frac);
  const g = Math.round(a[1] + (b[1] - a[1]) * frac);
  const bl = Math.round(a[2] + (b[2] - a[2]) * frac);
  return `rgb(${r},${g},${bl})`;
}

function prepare(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const height = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  return ctx;
}

/**
 * FFT spectrum bars with peak-hold overlay plus a scrolling spectrogram
 * waterfall. Frequency axis is log-spaced from 30 Hz to 18 kHz.
 */
export class SpectrumVisualizer {
  private bars: HTMLCanvasElement;
  private waterfall: HTMLCanvasElement;
  private history: HTMLCanvasElement;
  private scratch: HTMLCanvasElement;
  private historyCtx: CanvasRenderingContext2D | null = null;
  private peakHold: Float32Array = new Float32Array(0);
  private smoothed: Float32Array = new Float32Array(0);
  private historyWidth = 0;
  private historyHeight = 0;

  constructor(bars: HTMLCanvasElement, waterfall: HTMLCanvasElement) {
    this.bars = bars;
    this.waterfall = waterfall;
    this.history = document.createElement('canvas');
    this.scratch = document.createElement('canvas');
  }

  private ensureHistory(width: number, height: number): void {
    if (this.history.width === width && this.history.height === height) return;
    this.history.width = width;
    this.history.height = height;
    this.scratch.width = width;
    this.scratch.height = height;
    this.historyCtx = this.history.getContext('2d');
    this.historyCtx?.fillRect(0, 0, width, height);
    this.historyWidth = width;
    this.historyHeight = height;
  }

  draw(spectrum: Uint8Array, sampleRate: number, playing: boolean): void {
    const barsCtx = prepare(this.bars);
    const waterCtx = prepare(this.waterfall);
    if (!barsCtx || !waterCtx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.bars.width;
    const h = this.bars.height;
    if (this.peakHold.length !== 96) {
      this.peakHold = new Float32Array(96);
      this.smoothed = new Float32Array(96);
    }
    this.ensureHistory(w, h);

    barsCtx.clearRect(0, 0, w, h);
    const barCount = 96;
    const gap = Math.max(1, Math.floor(dpr));
    const barWidth = Math.max(1, (w - gap * (barCount - 1)) / barCount);
    const nyquist = sampleRate / 2;
    const maxFreq = Math.min(18000, nyquist);

    for (let i = 0; i < barCount; i++) {
      const t0 = i / barCount;
      const t1 = (i + 1) / barCount;
      const f0 = 30 * Math.pow(maxFreq / 30, t0);
      const f1 = 30 * Math.pow(maxFreq / 30, t1);
      const bin0 = Math.floor((f0 / nyquist) * spectrum.length);
      const bin1 = Math.max(bin0 + 1, Math.floor((f1 / nyquist) * spectrum.length));
      let peak = 0;
      for (let b = bin0; b < bin1 && b < spectrum.length; b++) peak = Math.max(peak, spectrum[b]);
      const value = Math.pow(peak / 255, 1.15);
      this.smoothed[i] = Math.max(value, this.smoothed[i] * 0.82);
      this.peakHold[i] = Math.max(value, this.peakHold[i] - 0.008);
      const x = i * (barWidth + gap);
      const barH = Math.max(1, this.smoothed[i] * h * 0.92);
      const gradient = barsCtx.createLinearGradient(0, h, 0, h - barH);
      gradient.addColorStop(0, '#0e7490');
      gradient.addColorStop(0.55, '#06b6d4');
      gradient.addColorStop(0.85, '#f59e0b');
      gradient.addColorStop(1, '#fde68a');
      barsCtx.fillStyle = gradient;
      barsCtx.fillRect(x, h - barH, barWidth, barH);
      const peakY = h - this.peakHold[i] * h * 0.92;
      barsCtx.fillStyle = 'rgba(253, 230, 138, 0.85)';
      barsCtx.fillRect(x, Math.max(1, peakY), barWidth, Math.max(1, dpr));
    }

    if (!playing) {
      barsCtx.fillStyle = 'rgba(18, 20, 26, 0.35)';
      barsCtx.fillRect(0, 0, w, h);
    }

    // Scrolling waterfall: shift the history bitmap left, paint a new column.
    const historyCtx = this.historyCtx;
    if (historyCtx) {
      const column = Math.max(2, Math.floor(dpr * 2));
      const scratchCtx = this.scratch.getContext('2d');
      if (scratchCtx) {
        // copy through a scratch canvas: self drawImage on the same canvas is
        // not reliable across engines when using composite "copy"
        scratchCtx.clearRect(0, 0, this.historyWidth, this.historyHeight);
        scratchCtx.drawImage(this.history, 0, 0);
        historyCtx.clearRect(0, 0, this.historyWidth, this.historyHeight);
        historyCtx.drawImage(this.scratch, -column, 0);
      }
      const totalRows = this.historyHeight;
      for (let y = 0; y < totalRows; y++) {
        const fraction = 1 - y / totalRows;
        const freq = 30 * Math.pow(maxFreq / 30, fraction);
        const bin = Math.min(spectrum.length - 1, Math.floor((freq / nyquist) * spectrum.length));
        const intensity = Math.pow(spectrum[bin] / 255, 1.5);
        historyCtx.fillStyle = heatColor(intensity);
        historyCtx.fillRect(this.historyWidth - column, y, column, 1);
      }
      waterCtx.clearRect(0, 0, w, h);
      waterCtx.drawImage(this.history, 0, 0);
      waterCtx.fillStyle = 'rgba(255,255,255,0.04)';
      for (let y = 0; y < h; y += Math.floor(h / 6)) waterCtx.fillRect(0, y, w, 1);
    }
  }

  reset(): void {
    this.peakHold.fill(0);
    this.smoothed.fill(0);
    const ctx = this.history.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#080a0f';
      ctx.fillRect(0, 0, this.history.width, this.history.height);
    }
  }
}
