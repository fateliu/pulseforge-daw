function prep(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.floor(canvas.clientWidth * dpr));
  const h = Math.max(1, Math.floor(canvas.clientHeight * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return ctx;
}

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, dpr: number): void {
  ctx.strokeStyle = 'rgba(120, 145, 170, 0.12)';
  ctx.lineWidth = dpr;
  const stepX = w / 8;
  const stepY = h / 4;
  ctx.beginPath();
  for (let x = stepX; x < w; x += stepX) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = stepY; y < h; y += stepY) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(120, 145, 170, 0.18)';
  ctx.beginPath();
  ctx.moveTo(0, h / 2);
  ctx.lineTo(w, h / 2);
  ctx.stroke();
}

/** Dual-channel oscilloscope + stereo phase (Lissajous) display. */
export class ScopeVisualizer {
  private waveCanvas: HTMLCanvasElement;
  private phaseCanvas: HTMLCanvasElement;

  constructor(waveCanvas: HTMLCanvasElement, phaseCanvas: HTMLCanvasElement) {
    this.waveCanvas = waveCanvas;
    this.phaseCanvas = phaseCanvas;
  }

  draw(waveform: Float32Array, left: Float32Array, right: Float32Array, playing: boolean): void {
    const ctx = prep(this.waveCanvas);
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.waveCanvas.width;
    const h = this.waveCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0c11';
    ctx.fillRect(0, 0, w, h);
    drawGrid(ctx, w, h, dpr);

    const source = waveform.length > 0 ? waveform : left;
    let energy = 0;
    for (let i = 0; i < source.length; i++) energy += source[i] * source[i];
    const rms = Math.sqrt(energy / Math.max(1, source.length));
    if (rms < 0.0004 || !playing) {
      ctx.fillStyle = 'rgba(6, 182, 212, 0.35)';
      ctx.font = `${Math.round(9 * dpr)}px ui-monospace, monospace`;
      ctx.fillText('STANDBY', 8 * dpr, 14 * dpr);
      this.drawPhase(left, right, playing);
      return;
    }

    const steps = Math.min(source.length, w * 1.5);
    ctx.beginPath();
    for (let i = 0; i < steps; i++) {
      const index = Math.floor((i / steps) * source.length);
      const x = (i / steps) * w;
      const y = h / 2 - source[index] * h * 0.44;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 1.3 * dpr;
    ctx.shadowColor = 'rgba(34, 211, 238, 0.65)';
    ctx.shadowBlur = 6 * dpr;
    ctx.stroke();
    ctx.shadowBlur = 0;
    this.drawPhase(left, right, playing);
  }

  private drawPhase(left: Float32Array, right: Float32Array, playing: boolean): void {
    const ctx = prep(this.phaseCanvas);
    if (!ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = this.phaseCanvas.width;
    const h = this.phaseCanvas.height;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = '#0a0c11';
    ctx.fillRect(0, 0, w, h);
    drawGrid(ctx, w, h, dpr);
    ctx.strokeStyle = 'rgba(245, 158, 11, 0.18)';
    ctx.beginPath();
    ctx.moveTo(w / 2, 0);
    ctx.lineTo(w / 2, h);
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    if (!playing) return;
    const count = Math.min(left.length, right.length, 2048);
    ctx.beginPath();
    for (let i = 0; i < count; i += 2) {
      const x = w / 2 + left[i] * w * 0.46;
      const y = h / 2 - right[i] * h * 0.46;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
    ctx.lineWidth = 0.8 * dpr;
    ctx.stroke();
  }
}
