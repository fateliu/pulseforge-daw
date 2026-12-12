import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactElement } from 'react';
import type { DawApi } from './useDaw';
import type { Track } from '../model/types';
import { Knob } from './Knob';
import { clamp } from '../model/musicTheory';

function VerticalFader({
  value,
  onChange,
  onStart,
  onEnd,
  label,
}: {
  value: number;
  onChange: (value: number) => void;
  onStart: () => void;
  onEnd: () => void;
  label: string;
}): ReactElement {
  const ref = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  const apply = (clientY: number): void => {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return;
    onChange(clamp(1 - (clientY - rect.top) / rect.height, 0, 1));
  };

  const down = (event: ReactPointerEvent<HTMLDivElement>): void => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragging.current = true;
    onStart();
    apply(event.clientY);
  };

  return (
    <div
      ref={ref}
      className="v-fader"
      onPointerDown={down}
      onPointerMove={(event) => {
        if (dragging.current) apply(event.clientY);
      }}
      onPointerUp={(event) => {
        if (!dragging.current) return;
        dragging.current = false;
        if (event.currentTarget.hasPointerCapture(event.pointerId)) {
          event.currentTarget.releasePointerCapture(event.pointerId);
        }
        onEnd();
      }}
      onPointerCancel={() => {
        dragging.current = false;
        onEnd();
      }}
      onDoubleClick={() => onChange(0.7)}
      role="slider"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={1}
      aria-valuenow={value}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp') onChange(clamp(value + 0.02, 0, 1));
        if (event.key === 'ArrowDown') onChange(clamp(value - 0.02, 0, 1));
      }}
    >
      <div className="v-fader-track" />
      <div className="v-fader-fill" style={{ height: `${value * 100}%` }} />
      <div className="v-fader-thumb" style={{ bottom: `calc(${value * 100}% - 4px)` }} />
    </div>
  );
}

function ChannelStrip({ track, index, daw }: { track: Track; index: number; daw: DawApi }): ReactElement {
  const meterRef = useRef<HTMLDivElement>(null);
  const selected = daw.selectedTrackId === track.id;

  useEffect(() => {
    const unsubscribe = daw.frameBus.subscribe((frame) => {
      if (!meterRef.current) return;
      const peak = Math.min(1, frame.trackPeaks[track.id] ?? 0);
      meterRef.current.style.transform = `scaleY(${Math.max(0.015, Math.pow(peak, 0.62))})`;
      meterRef.current.style.background =
        peak > 0.9
          ? 'linear-gradient(to top, #10b981 0%, #f59e0b 55%, #ef4444 100%)'
          : 'linear-gradient(to top, #0e7490 0%, #10b981 50%, #f59e0b 100%)';
    });
    return unsubscribe;
  }, [daw.frameBus, track.id]);

  const db = track.mixer.volume > 0.001 ? 20 * Math.log10(track.mixer.volume) : -60;

  return (
    <div
      className={`channel ${selected ? 'is-selected' : ''} ${track.mixer.mute ? 'is-muted' : ''}`}
      onClick={() => daw.selectTrack(track.id)}
      role="button"
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'Enter') daw.selectTrack(track.id);
      }}
    >
      <div className="channel-head">
        <span className="channel-index">{String(index + 1).padStart(2, '0')}</span>
        <span className="channel-name">{track.name}</span>
        <span className="channel-color" style={{ background: track.color, boxShadow: `0 0 8px ${track.color}` }} />
      </div>
      <div className="channel-kind">{track.kind === 'drum' ? '8-VOICE DRUM' : track.kind === 'fm' ? '2-OP FM' : track.kind === 'bass' ? 'MONO ACID' : 'POLY SUB'}</div>
      <div className="channel-mute-row">
        <button
          type="button"
          className={`ms-btn ${track.mixer.mute ? 'is-on mute' : ''}`}
          onClick={(event) => { event.stopPropagation(); daw.updateMixer(track.id, { mute: !track.mixer.mute }); }}
          title="静音"
        >M</button>
        <button
          type="button"
          className={`ms-btn ${track.mixer.solo ? 'is-on solo' : ''}`}
          onClick={(event) => { event.stopPropagation(); daw.updateMixer(track.id, { solo: !track.mixer.solo }); }}
          title="独奏"
        >S</button>
        <div className="channel-db">{db > -60 ? `${db.toFixed(1)}` : '-∞'}</div>
      </div>
      <div className="channel-body">
        <div className="meter-column">
          <div className="meter-track">
            <div ref={meterRef} className="meter-fill" />
          </div>
        </div>
        <VerticalFader
          value={track.mixer.volume}
          label={`${track.name} volume`}
          onChange={(volume) => daw.updateMixer(track.id, { volume })}
          onStart={() => daw.beginEdit(`volume ${track.name}`)}
          onEnd={daw.endEdit}
        />
        <div className="fader-ticks">
          <span>0</span>
          <span>-6</span>
          <span>-12</span>
          <span>-∞</span>
        </div>
      </div>
      <div className="channel-knobs">
        <Knob
          label="PAN"
          value={track.mixer.pan}
          min={-1}
          max={1}
          step={0.01}
          size={34}
          color="#7dd3fc"
          defaultValue={0}
          format={(v) => (Math.abs(v) < 0.02 ? 'C' : `${v > 0 ? 'R' : 'L'}${Math.round(Math.abs(v) * 100)}`)}
          onChange={(pan) => daw.updateMixer(track.id, { pan })}
          onGestureStart={() => daw.beginEdit('pan')}
          onGestureEnd={daw.endEdit}
        />
        <div className="send-knobs">
          <Knob
            label="REV"
            value={track.mixer.reverbSend}
            min={0}
            max={1}
            step={0.01}
            size={26}
            color="#06b6d4"
            defaultValue={0.2}
            format={(v) => `${Math.round(v * 100)}`}
            onChange={(reverbSend) => daw.updateMixer(track.id, { reverbSend })}
            onGestureStart={() => daw.beginEdit('reverb send')}
            onGestureEnd={daw.endEdit}
          />
          <Knob
            label="DLY"
            value={track.mixer.delaySend}
            min={0}
            max={1}
            step={0.01}
            size={26}
            color="#a78bfa"
            defaultValue={0.12}
            format={(v) => `${Math.round(v * 100)}`}
            onChange={(delaySend) => daw.updateMixer(track.id, { delaySend })}
            onGestureStart={() => daw.beginEdit('delay send')}
            onGestureEnd={daw.endEdit}
          />
        </div>
      </div>
    </div>
  );
}

export function TrackRack({ daw }: { daw: DawApi }): ReactElement {
  return (
    <aside className="track-rack">
      <div className="rack-head">
        <span>MIXER</span>
        <strong>6 CH</strong>
        <span className="rack-hint">M / S · PAN · SEND</span>
      </div>
      <div className="channels">
        {daw.tracks.map((track, index) => (
          <ChannelStrip key={track.id} track={track} index={index} daw={daw} />
        ))}
      </div>
      <div className="rack-foot">
        <span>BUS</span>
        <span>REV · DLY · LIM</span>
        <span className="led-strip"><i /><i /><i /><i /><i /></span>
      </div>
    </aside>
  );
}
