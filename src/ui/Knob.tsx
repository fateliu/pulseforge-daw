import { useCallback, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

export interface KnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  size?: number;
  unit?: string;
  color?: string;
  defaultValue?: number;
  format?: (value: number) => string;
  disabled?: boolean;
}

const START_ANGLE = -135;
const SWEEP = 270;

function polar(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const rad = ((degrees - 90) * Math.PI) / 180;
  return { x: cx + radius * Math.cos(rad), y: cy + radius * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, radius: number, from: number, to: number): string {
  const start = polar(cx, cy, radius, from);
  const end = polar(cx, cy, radius, to);
  const large = Math.abs(to - from) > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${radius} ${radius} 0 ${large} 1 ${end.x} ${end.y}`;
}

/**
 * Skeuomorphic SVG knob: vertical drag, Shift for fine control, double click
 * to reset, arrow keys for accessibility, amber LED arc with tick marks.
 */
export function Knob({
  label,
  value,
  min,
  max,
  step = 0.001,
  onChange,
  onGestureStart,
  onGestureEnd,
  size = 52,
  unit = '',
  color = '#f59e0b',
  defaultValue,
  format,
  disabled = false,
}: KnobProps) {
  const [dragging, setDragging] = useState(false);
  const drag = useRef({ y: 0, value: 0, fine: false });
  const span = Math.max(0.0001, max - min);
  const norm = Math.max(0, Math.min(1, (value - min) / span));
  const angle = START_ANGLE + norm * SWEEP;

  const quantize = useCallback((raw: number): number => {
    const stepped = Math.round(raw / step) * step;
    return Math.max(min, Math.min(max, Number(stepped.toFixed(6))));
  }, [max, min, step]);

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (disabled) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { y: event.clientY, value, fine: event.shiftKey };
    setDragging(true);
    onGestureStart?.();
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!dragging || disabled) return;
    const sensitivity = (event.shiftKey ? 0.25 : 1) * (span / 160);
    const delta = (drag.current.y - event.clientY) * sensitivity;
    onChange(quantize(drag.current.value + delta));
  };

  const finish = (event: ReactPointerEvent<SVGSVGElement>): void => {
    if (!dragging) return;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    onGestureEnd?.();
  };

  const reset = (): void => {
    if (disabled) return;
    onChange(defaultValue ?? (min + max) / 2);
  };

  const shown = format ? format(value) : `${value >= 100 ? value.toFixed(0) : value.toFixed(2)}${unit}`;
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.36;
  const end = polar(cx, cy, radius, angle);

  return (
    <div className={`knob ${disabled ? 'is-disabled' : ''}`} data-label={label}>
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finish}
        onPointerCancel={finish}
        onDoubleClick={reset}
        onKeyDown={(event) => {
          if (event.key === 'ArrowUp' || event.key === 'ArrowRight') {
            event.preventDefault();
            onChange(quantize(value + step * (event.shiftKey ? 1 : 10)));
          } else if (event.key === 'ArrowDown' || event.key === 'ArrowLeft') {
            event.preventDefault();
            onChange(quantize(value - step * (event.shiftKey ? 1 : 10)));
          }
        }}
        role="slider"
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={value}
        tabIndex={0}
        className="knob-svg"
      >
        <circle cx={cx} cy={cy + 1} r={radius + 3} fill="rgba(0,0,0,0.55)" />
        <circle cx={cx} cy={cy} r={radius + 3} fill="#171b23" stroke="#2b3240" strokeWidth={1} />
        {Array.from({ length: 11 }, (_, i) => {
          const tickAngle = START_ANGLE + (i / 10) * SWEEP;
          const inner = polar(cx, cy, radius + 5, tickAngle);
          const outer = polar(cx, cy, radius + 7.5, tickAngle);
          return (
            <line
              key={i}
              x1={inner.x}
              y1={inner.y}
              x2={outer.x}
              y2={outer.y}
              stroke={i / 10 <= norm ? color : '#39414f'}
              strokeWidth={1.2}
              strokeLinecap="round"
            />
          );
        })}
        <path
          d={arcPath(cx, cy, radius, START_ANGLE, START_ANGLE + SWEEP)}
          fill="none"
          stroke="#2a303c"
          strokeWidth={4}
          strokeLinecap="round"
        />
        {norm > 0.005 && (
          <path
            d={arcPath(cx, cy, radius, START_ANGLE, angle)}
            fill="none"
            stroke={color}
            strokeWidth={4}
            strokeLinecap="round"
            style={{ filter: `drop-shadow(0 0 3px ${color}66)` }}
          />
        )}
        <circle cx={cx} cy={cy} r={radius - 3} fill="url(#knobFace)" stroke="#0b0d12" strokeWidth={1} />
        <defs>
          <radialGradient id="knobFace" cx="35%" cy="28%" r="80%">
            <stop offset="0%" stopColor="#333b49" />
            <stop offset="55%" stopColor="#1d222c" />
            <stop offset="100%" stopColor="#12151c" />
          </radialGradient>
        </defs>
        <line
          x1={cx}
          y1={cy}
          x2={polar(cx, cy, radius - 7, angle).x}
          y2={polar(cx, cy, radius - 7, angle).y}
          stroke={dragging ? '#ffffff' : color}
          strokeWidth={2}
          strokeLinecap="round"
        />
        <circle cx={end.x} cy={end.y} r={1.8} fill={color} />
      </svg>
      <div className="knob-label">{label}</div>
      <div className="knob-value" style={{ color: dragging ? '#fff' : color }}>{shown}</div>
    </div>
  );
}
