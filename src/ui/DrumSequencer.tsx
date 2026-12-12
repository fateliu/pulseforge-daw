import { useEffect, useState, type ReactElement } from 'react';
import type { DawApi } from './useDaw';
import { DRUM_LABELS, DRUM_VOICES } from '../model/types';

const CYCLE = [0.85, 1, 0.45, 0];

function nextVelocity(current: number): number {
  if (current <= 0) return CYCLE[0];
  const index = CYCLE.findIndex((value) => Math.abs(value - current) < 0.01);
  return index === -1 || index === CYCLE.length - 1 ? 0 : CYCLE[index + 1];
}

export function DrumSequencer({ daw }: { daw: DawApi }): ReactElement {
  const track = daw.selectedTrack;
  const [page, setPage] = useState<'A' | 'B' | 'ALL'>('A');
  const [currentStep, setCurrentStep] = useState(-1);

  useEffect(() => {
    const unsubscribe = daw.frameBus.subscribe(() => {
      const step = daw.engine.isPlaying ? Math.floor(daw.engine.getPositionBeat() / 0.25) % 32 : -1;
      setCurrentStep((previous) => (previous === step ? previous : step));
    });
    return unsubscribe;
  }, [daw.engine, daw.frameBus]);

  if (track.kind !== 'drum') {
    return (
      <div className="drum-empty">
        <p>当前轨道不是鼓机轨道。</p>
        <p className="muted">选择 DRUM MACHINE 轨道以编辑 8 声道步进节奏，或切换到钢琴卷帘编辑旋律。</p>
      </div>
    );
  }

  const steps = page === 'A' ? 16 : page === 'B' ? 16 : 32;
  const offset = page === 'B' ? 16 : 0;

  return (
    <div className="drum-sequencer">
      <div className="editor-toolbar">
        <div className="toolbar-title">
          <span className="track-dot" style={{ background: track.color, boxShadow: `0 0 8px ${track.color}` }} />
          <strong>{track.name}</strong>
          <span className="badge">8 VOICE</span>
        </div>
        <div className="toolbar-group">
          <span className="mini-label">PATTERN</span>
          {(['A', 'B', 'ALL'] as const).map((value) => (
            <button
              key={value}
              type="button"
              className={`chip ${page === value ? 'is-active' : ''}`}
              onClick={() => setPage(value)}
            >
              {value === 'ALL' ? '32 STEP' : `PAT ${value}`}
            </button>
          ))}
        </div>
        <div className="toolbar-group">
          <button type="button" className="chip" onClick={() => daw.randomizeDrums(track.id)}>RANDOM</button>
          <button type="button" className="chip" onClick={() => daw.clearSteps(track.id)}>CLEAR</button>
        </div>
        <div className="toolbar-hint">单击循环力度 · 0 → 85% → 100% → 45% · 右键清除 · 每格 1/16</div>
      </div>

      <div className="drum-body">
        <div className="drum-ruler" style={{ gridTemplateColumns: `120px repeat(${steps}, 1fr)` }}>
          <span className="ruler-spacer">VOICE</span>
          {Array.from({ length: steps }, (_, i) => {
            const absolute = i + offset;
            const isBeat = absolute % 4 === 0;
            const isBar = absolute % 16 === 0;
            return (
              <span key={i} className={`step-number ${isBeat ? 'beat' : ''} ${isBar ? 'bar' : ''}`}>
                {isBeat ? Math.floor(absolute / 4) + 1 : '·'}
              </span>
            );
          })}
        </div>
        <div className="drum-grid">
          {DRUM_VOICES.map((voice, voiceIndex) => (
            <div
              key={voice}
              className="drum-row"
              style={{ gridTemplateColumns: `120px repeat(${steps}, 1fr)` }}
            >
              <div className="voice-label">
                <span className={`voice-led ${track.pattern.steps[voiceIndex].some((v) => v > 0) ? 'on' : ''}`} />
                <span className="voice-name">{DRUM_LABELS[voice]}</span>
                <span className="voice-meta">{voiceIndex < 5 ? 'SYN' : 'PERC'}</span>
              </div>
              {Array.from({ length: steps }, (_, i) => {
                const absolute = i + offset;
                const velocity = track.pattern.steps[voiceIndex][absolute] ?? 0;
                const isCurrent = currentStep === absolute;
                const isBeat = absolute % 4 === 0;
                const isBar = absolute % 16 === 0;
                return (
                  <button
                    key={i}
                    type="button"
                    className={`step-cell ${velocity > 0 ? 'is-hit' : ''} ${velocity >= 0.99 ? 'is-accent' : ''} ${isCurrent ? 'is-current' : ''} ${isBar ? 'is-bar' : isBeat ? 'is-beat' : ''}`}
                    style={velocity > 0 ? { opacity: 0.55 + velocity * 0.45 } : undefined}
                    onClick={(event) => {
                      const next = event.shiftKey ? (velocity > 0 ? 0 : 1) : nextVelocity(velocity);
                      daw.setDrumStep(track.id, voiceIndex, absolute, next);
                    }}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      daw.setDrumStep(track.id, voiceIndex, absolute, 0);
                    }}
                    aria-label={`${voice} step ${absolute + 1} velocity ${velocity.toFixed(2)}`}
                    title={`${DRUM_LABELS[voice]} · STEP ${absolute + 1} · ${Math.round(velocity * 100)}%`}
                  >
                    <span className="step-fill" />
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <div className="drum-foot">
        <span>VELOCITY LANE</span>
        <div className="velocity-legend">
          <i className="v1" /> 45%
          <i className="v2" /> 85%
          <i className="v3" /> 100%
        </div>
        <span className="drum-hint">PATTERN 每两小节循环一次 · 32 步 = 8 BEATS</span>
      </div>
    </div>
  );
}
