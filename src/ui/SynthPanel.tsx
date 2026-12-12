import { useEffect, useRef, useState, type ReactElement, type ReactNode } from 'react';
import type { DawApi } from './useDaw';
import { Knob } from './Knob';
import {
  DRUM_LABELS,
  DRUM_VOICES,
  type ADSR,
  type BassPatch,
  type DrumVoiceId,
  type FMPatch,
  type PolyPatch,
  type Waveform,
} from '../model/types';

const WAVES: readonly Waveform[] = ['sawtooth', 'square', 'triangle', 'sine'];
const WAVE_LABELS: Record<Waveform, string> = {
  sawtooth: 'SAW',
  square: 'SQR',
  triangle: 'TRI',
  sine: 'SIN',
};

function EnvelopeDisplay({ adsr, color }: { adsr: ADSR; color: string }): ReactElement {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const width = canvas.clientWidth || 220;
    const height = canvas.clientHeight || 64;
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);
    const pad = 6;
    const top = pad;
    const bottom = height - pad;
    const attack = Math.max(0.005, adsr.attack);
    const decay = Math.max(0.01, adsr.decay);
    const release = Math.max(0.02, adsr.release);
    const sustainTime = 0.5;
    const total = attack + decay + sustainTime + release;
    const x = (time: number): number => pad + (time / total) * (width - pad * 2);
    const y = (level: number): number => bottom - level * (bottom - top);

    ctx.strokeStyle = 'rgba(120, 145, 170, 0.18)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 4; i++) {
      const gy = top + ((bottom - top) * i) / 4;
      ctx.beginPath();
      ctx.moveTo(pad, gy);
      ctx.lineTo(width - pad, gy);
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    ctx.lineTo(x(attack), y(1));
    ctx.lineTo(x(attack + decay), y(adsr.sustain));
    ctx.lineTo(x(attack + decay + sustainTime), y(adsr.sustain));
    ctx.lineTo(x(total), y(0));
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.8;
    ctx.shadowColor = `${color}88`;
    ctx.shadowBlur = 6;
    ctx.stroke();
    ctx.lineTo(x(0), y(0));
    ctx.closePath();
    const fill = ctx.createLinearGradient(0, top, 0, bottom);
    fill.addColorStop(0, `${color}55`);
    fill.addColorStop(1, 'rgba(6, 182, 212, 0.02)');
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(200, 215, 230, 0.55)';
    ctx.font = '8px ui-monospace, monospace';
    ctx.fillText('A', x(attack / 2) - 2, bottom - 2);
    ctx.fillText('D', x(attack + decay / 2) - 2, bottom - 2);
    ctx.fillText('S', x(attack + decay + sustainTime / 2) - 2, bottom - 2);
    ctx.fillText('R', x(attack + decay + sustainTime + release / 2) - 2, bottom - 2);
  }, [adsr, color]);

  return <canvas ref={ref} className="envelope-canvas" />;
}

function Section({ title, children }: { title: string; children: ReactNode }): ReactElement {
  return (
    <div className="knob-section">
      <div className="section-title">{title}</div>
      <div className="section-knobs">{children}</div>
    </div>
  );
}

export function SynthPanel({ daw }: { daw: DawApi }): ReactElement {
  const [collapsed, setCollapsed] = useState(false);
  const track = daw.selectedTrack;
  const commitStart = (label: string) => () => daw.beginEdit(label);

  const renderPoly = (patch: PolyPatch): ReactElement => (
    <>
      <Section title="OSCILLATORS">
        <label className="wave-select">
          <span>OSC 1</span>
          <select value={patch.wave1} onChange={(event) => daw.updatePatch(track.id, { wave1: event.target.value })}>
            {WAVES.map((w) => <option key={w} value={w}>{WAVE_LABELS[w]}</option>)}
          </select>
        </label>
        <label className="wave-select">
          <span>OSC 2</span>
          <select value={patch.wave2} onChange={(event) => daw.updatePatch(track.id, { wave2: event.target.value })}>
            {WAVES.map((w) => <option key={w} value={w}>{WAVE_LABELS[w]}</option>)}
          </select>
        </label>
        <Knob label="DETUNE" value={patch.detune} min={0} max={50} step={1} size={38} color="#f59e0b" defaultValue={12} unit="ct"
          onChange={(detune) => daw.updatePatch(track.id, { detune })} onGestureStart={commitStart('detune')} onGestureEnd={daw.endEdit} />
        <Knob label="OSC 2 MIX" value={patch.osc2Level} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0.5}
          onChange={(osc2Level) => daw.updatePatch(track.id, { osc2Level })} onGestureStart={commitStart('osc mix')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <Knob label="SUB" value={patch.subLevel} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0}
          onChange={(subLevel) => daw.updatePatch(track.id, { subLevel })} onGestureStart={commitStart('sub')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
      <Section title="FILTER">
        <Knob label="CUTOFF" value={patch.cutoff} min={80} max={16000} step={10} size={44} color="#06b6d4" defaultValue={2200} unit="Hz"
          onChange={(cutoff) => daw.updatePatch(track.id, { cutoff })} onGestureStart={commitStart('cutoff')} onGestureEnd={daw.endEdit} format={(v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`} />
        <Knob label="RESO" value={patch.resonance} min={0} max={20} step={0.1} size={38} color="#06b6d4" defaultValue={2}
          onChange={(resonance) => daw.updatePatch(track.id, { resonance })} onGestureStart={commitStart('resonance')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(1)} />
        <Knob label="ENV AMT" value={patch.filterEnv} min={0} max={1} step={0.01} size={38} color="#06b6d4" defaultValue={0.3}
          onChange={(filterEnv) => daw.updatePatch(track.id, { filterEnv })} onGestureStart={commitStart('filter env')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <div className="env-block">
          <span className="env-title">FILTER ENV</span>
          <EnvelopeDisplay adsr={patch.filterADSR} color="#06b6d4" />
          <div className="env-knobs">
            {(['attack', 'decay', 'sustain', 'release'] as const).map((key) => (
              <Knob key={key} label={key.slice(0, 1).toUpperCase()} value={patch.filterADSR[key]} min={key === 'sustain' ? 0 : 0.002} max={key === 'sustain' ? 1 : 3} step={0.005} size={28} color="#06b6d4"
                defaultValue={key === 'sustain' ? 0.5 : 0.2}
                onChange={(value) => daw.updatePatch(track.id, { filterADSR: { ...patch.filterADSR, [key]: value } })}
                onGestureStart={commitStart('filter adsr')} onGestureEnd={daw.endEdit} />
            ))}
          </div>
        </div>
      </Section>
      <Section title="AMP ENV · LFO">
        <div className="env-block">
          <EnvelopeDisplay adsr={patch.ampADSR} color="#10b981" />
          <div className="env-knobs">
            {(['attack', 'decay', 'sustain', 'release'] as const).map((key) => (
              <Knob key={key} label={key.slice(0, 1).toUpperCase()} value={patch.ampADSR[key]} min={key === 'sustain' ? 0 : 0.002} max={key === 'sustain' ? 1 : 4} step={0.005} size={28} color="#10b981"
                defaultValue={key === 'sustain' ? 0.6 : 0.2}
                onChange={(value) => daw.updatePatch(track.id, { ampADSR: { ...patch.ampADSR, [key]: value } })}
                onGestureStart={commitStart('amp adsr')} onGestureEnd={daw.endEdit} />
            ))}
          </div>
        </div>
        <Knob label="LFO RATE" value={patch.lfoRate} min={0.05} max={12} step={0.01} size={34} color="#a78bfa" defaultValue={0.5} unit="Hz"
          onChange={(lfoRate) => daw.updatePatch(track.id, { lfoRate })} onGestureStart={commitStart('lfo rate')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(2)} />
        <Knob label="LFO DEPTH" value={patch.lfoDepth} min={0} max={1} step={0.01} size={34} color="#a78bfa" defaultValue={0}
          onChange={(lfoDepth) => daw.updatePatch(track.id, { lfoDepth })} onGestureStart={commitStart('lfo depth')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <Knob label="SPREAD" value={patch.spread} min={0} max={1} step={0.01} size={34} color="#a78bfa" defaultValue={0.5}
          onChange={(spread) => daw.updatePatch(track.id, { spread })} onGestureStart={commitStart('spread')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <Knob label="LEVEL" value={patch.volume} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0.35}
          onChange={(volume) => daw.updatePatch(track.id, { volume })} onGestureStart={commitStart('synth level')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
    </>
  );

  const renderBass = (patch: BassPatch): ReactElement => (
    <>
      <Section title="OSCILLATOR">
        <label className="wave-select">
          <span>MAIN</span>
          <select value={patch.wave} onChange={(event) => daw.updatePatch(track.id, { wave: event.target.value })}>
            {WAVES.map((w) => <option key={w} value={w}>{WAVE_LABELS[w]}</option>)}
          </select>
        </label>
        <label className="wave-select">
          <span>SUB</span>
          <select value={patch.subWave} onChange={(event) => daw.updatePatch(track.id, { subWave: event.target.value })}>
            {WAVES.map((w) => <option key={w} value={w}>{WAVE_LABELS[w]}</option>)}
          </select>
        </label>
        <Knob label="SUB MIX" value={patch.subLevel} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0.4}
          onChange={(subLevel) => daw.updatePatch(track.id, { subLevel })} onGestureStart={commitStart('sub mix')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <Knob label="DRIVE" value={patch.drive} min={0} max={1} step={0.01} size={38} color="#fb7185" defaultValue={0.3}
          onChange={(drive) => daw.updatePatch(track.id, { drive })} onGestureStart={commitStart('drive')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
      <Section title="ACID FILTER">
        <Knob label="CUTOFF" value={patch.cutoff} min={60} max={4000} step={1} size={46} color="#10b981" defaultValue={320} unit="Hz"
          onChange={(cutoff) => daw.updatePatch(track.id, { cutoff })} onGestureStart={commitStart('bass cutoff')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v)}`} />
        <Knob label="RESO" value={patch.resonance} min={0} max={24} step={0.1} size={38} color="#10b981" defaultValue={12}
          onChange={(resonance) => daw.updatePatch(track.id, { resonance })} onGestureStart={commitStart('bass reso')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(1)} />
        <Knob label="ENV AMT" value={patch.envAmount} min={0} max={1} step={0.01} size={38} color="#10b981" defaultValue={0.7}
          onChange={(envAmount) => daw.updatePatch(track.id, { envAmount })} onGestureStart={commitStart('env amount')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
        <Knob label="DECAY" value={patch.envDecay} min={0.03} max={1} step={0.005} size={34} color="#10b981" defaultValue={0.2} unit="s"
          onChange={(envDecay) => daw.updatePatch(track.id, { envDecay })} onGestureStart={commitStart('env decay')} onGestureEnd={daw.endEdit} format={(v) => `${(v * 1000).toFixed(0)}`} />
        <Knob label="GLIDE" value={patch.glide} min={0.001} max={0.3} step={0.001} size={34} color="#06b6d4" defaultValue={0.03} unit="s"
          onChange={(glide) => daw.updatePatch(track.id, { glide })} onGestureStart={commitStart('glide')} onGestureEnd={daw.endEdit} format={(v) => `${(v * 1000).toFixed(0)}`} />
        <Knob label="LEVEL" value={patch.volume} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0.5}
          onChange={(volume) => daw.updatePatch(track.id, { volume })} onGestureStart={commitStart('bass level')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
      <Section title="SATURATION">
        <div className="drive-visual">
          <span>tanh</span>
          <div className="drive-bar"><i style={{ width: `${patch.drive * 100}%` }} /></div>
          <small>POST FILTER</small>
        </div>
      </Section>
    </>
  );

  const renderFM = (patch: FMPatch): ReactElement => (
    <>
      <Section title="FM OPERATORS">
        <label className="wave-select">
          <span>CARRIER</span>
          <select value={patch.carrier} onChange={(event) => daw.updatePatch(track.id, { carrier: event.target.value })}>
            {WAVES.map((w) => <option key={w} value={w}>{WAVE_LABELS[w]}</option>)}
          </select>
        </label>
        <Knob label="RATIO" value={patch.ratio} min={0.5} max={8} step={0.01} size={42} color="#06b6d4" defaultValue={2}
          onChange={(ratio) => daw.updatePatch(track.id, { ratio })} onGestureStart={commitStart('ratio')} onGestureEnd={daw.endEdit} format={(v) => `${v.toFixed(2)}:1`} />
        <Knob label="INDEX" value={patch.index} min={0} max={10} step={0.01} size={42} color="#06b6d4" defaultValue={3}
          onChange={(index) => daw.updatePatch(track.id, { index })} onGestureStart={commitStart('index')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(2)} />
        <Knob label="IDX DECAY" value={patch.indexDecay} min={0.02} max={3} step={0.005} size={34} color="#06b6d4" defaultValue={0.4} unit="s"
          onChange={(indexDecay) => daw.updatePatch(track.id, { indexDecay })} onGestureStart={commitStart('index decay')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(2)} />
        <Knob label="CHORUS" value={patch.chorus} min={0} max={1} step={0.01} size={34} color="#a78bfa" defaultValue={0.2}
          onChange={(chorus) => daw.updatePatch(track.id, { chorus })} onGestureStart={commitStart('chorus')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
      <Section title="TONE">
        <Knob label="CUTOFF" value={patch.cutoff} min={200} max={16000} step={10} size={42} color="#10b981" defaultValue={5000}
          onChange={(cutoff) => daw.updatePatch(track.id, { cutoff })} onGestureStart={commitStart('fm cutoff')} onGestureEnd={daw.endEdit} format={(v) => v >= 1000 ? `${(v / 1000).toFixed(1)}k` : `${Math.round(v)}`} />
        <Knob label="RESO" value={patch.resonance} min={0} max={16} step={0.1} size={34} color="#10b981" defaultValue={1}
          onChange={(resonance) => daw.updatePatch(track.id, { resonance })} onGestureStart={commitStart('fm reso')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(1)} />
        <Knob label="LEVEL" value={patch.volume} min={0} max={1} step={0.01} size={38} color="#f59e0b" defaultValue={0.3}
          onChange={(volume) => daw.updatePatch(track.id, { volume })} onGestureStart={commitStart('fm level')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
      </Section>
      <Section title="AMP ENV">
        <div className="env-block">
          <EnvelopeDisplay adsr={patch.ampADSR} color="#10b981" />
          <div className="env-knobs">
            {(['attack', 'decay', 'sustain', 'release'] as const).map((key) => (
              <Knob key={key} label={key.slice(0, 1).toUpperCase()} value={patch.ampADSR[key]} min={key === 'sustain' ? 0 : 0.002} max={key === 'sustain' ? 1 : 4} step={0.005} size={26} color="#10b981"
                defaultValue={key === 'sustain' ? 0.5 : 0.2}
                onChange={(value) => daw.updatePatch(track.id, { ampADSR: { ...patch.ampADSR, [key]: value } })}
                onGestureStart={commitStart('fm adsr')} onGestureEnd={daw.endEdit} />
            ))}
          </div>
        </div>
      </Section>
    </>
  );

  const renderDrums = (): ReactElement => {
    const kit = track.drumKit;
    if (!kit) return <div className="muted">NO KIT</div>;
    return (
      <div className="drum-kit-grid">
        {DRUM_VOICES.map((voice: DrumVoiceId) => (
          <div className="drum-voice-card" key={voice}>
            <div className="voice-card-title">{DRUM_LABELS[voice]}</div>
            <Knob label="PITCH" value={kit[voice].pitch} min={30} max={90} step={0.5} size={30} color="#f59e0b" defaultValue={48}
              onChange={(pitch) => daw.updateDrumKit(track.id, voice, { pitch })} onGestureStart={commitStart('drum pitch')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(0)} />
            <Knob label="DECAY" value={kit[voice].decay} min={0.03} max={1.6} step={0.005} size={30} color="#06b6d4" defaultValue={0.2}
              onChange={(decay) => daw.updateDrumKit(track.id, voice, { decay })} onGestureStart={commitStart('drum decay')} onGestureEnd={daw.endEdit} format={(v) => `${(v * 1000).toFixed(0)}`} />
            <Knob label="LEVEL" value={kit[voice].level} min={0} max={1} step={0.01} size={30} color="#10b981" defaultValue={0.7}
              onChange={(level) => daw.updateDrumKit(track.id, voice, { level })} onGestureStart={commitStart('drum level')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
            <Knob label="TONE" value={kit[voice].tone} min={0} max={1} step={0.01} size={30} color="#a78bfa" defaultValue={0.5}
              onChange={(tone) => daw.updateDrumKit(track.id, voice, { tone })} onGestureStart={commitStart('drum tone')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
          </div>
        ))}
      </div>
    );
  };

  const patch = track.patch as PolyPatch | BassPatch | FMPatch;

  return (
    <section className={`synth-panel ${collapsed ? 'is-collapsed' : ''}`}>
      <div className="panel-head">
        <div className="panel-title">
          <span className="panel-led" />
          SYNTH RACK
          <span className="panel-track" style={{ color: track.color }}>{track.name}</span>
          <span className="panel-type">
            {track.kind === 'drum' ? 'DRUM KIT' : track.kind === 'bass' ? 'MONO BASS' : track.kind === 'fm' ? '2-OP FM' : 'POLY SUB'}
          </span>
        </div>
        <div className="panel-fx">
          <Knob label="EQ LO" value={daw.project.master.eqLow} min={-12} max={12} step={0.5} size={28} color="#7dd3fc" defaultValue={0}
            onChange={(eqLow) => daw.updateMaster({ eqLow })} onGestureStart={commitStart('eq low')} onGestureEnd={daw.endEdit}
            format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`} />
          <Knob label="EQ MID" value={daw.project.master.eqMid} min={-12} max={12} step={0.5} size={28} color="#7dd3fc" defaultValue={0}
            onChange={(eqMid) => daw.updateMaster({ eqMid })} onGestureStart={commitStart('eq mid')} onGestureEnd={daw.endEdit}
            format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`} />
          <Knob label="EQ HI" value={daw.project.master.eqHigh} min={-12} max={12} step={0.5} size={28} color="#7dd3fc" defaultValue={0}
            onChange={(eqHigh) => daw.updateMaster({ eqHigh })} onGestureStart={commitStart('eq high')} onGestureEnd={daw.endEdit}
            format={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}`} />
          <Knob label="REV DECAY" value={daw.project.master.reverbDecay} min={0.6} max={6} step={0.05} size={32} color="#06b6d4" defaultValue={2.8} unit="s"
            onChange={(reverbDecay) => daw.updateMaster({ reverbDecay })} onGestureStart={commitStart('reverb decay')} onGestureEnd={daw.endEdit} format={(v) => v.toFixed(1)} />
          <Knob label="DLY FDBK" value={daw.project.master.delayFeedback} min={0} max={0.85} step={0.01} size={32} color="#a78bfa" defaultValue={0.32}
            onChange={(delayFeedback) => daw.updateMaster({ delayFeedback })} onGestureStart={commitStart('delay feedback')} onGestureEnd={daw.endEdit} format={(v) => `${Math.round(v * 100)}`} />
          <Knob label="DLY DIV" value={daw.project.master.delayDivision} min={0.25} max={1.5} step={0.25} size={32} color="#a78bfa" defaultValue={0.75}
            onChange={(delayDivision) => daw.updateMaster({ delayDivision })} onGestureStart={commitStart('delay division')} onGestureEnd={daw.endEdit} format={(v) => (v === 0.75 ? '1/8D' : v === 1 ? '1/4' : v === 0.5 ? '1/8' : `${v.toFixed(2)}`)} />
          <button type="button" className="collapse-btn" onClick={() => setCollapsed((v) => !v)} title={collapsed ? '展开机架' : '折叠机架'}>
            {collapsed ? '▲' : '▼'}
          </button>
        </div>
      </div>
      {!collapsed && (
        <div className="panel-body">
          {track.kind === 'drum' ? renderDrums() : patch.kind === 'poly' ? renderPoly(patch) : patch.kind === 'bass' ? renderBass(patch) : renderFM(patch)}
          <div className="panel-info">
            <div className="info-line"><span>ENGINE</span><strong>{track.kind === 'drum' ? 'PURE SYNTH DRUMS' : 'WEB AUDIO DSP'}</strong></div>
            <div className="info-line"><span>VOICES</span><strong>{track.kind === 'drum' ? '8' : track.kind === 'poly' ? '16' : '1'}</strong></div>
            <div className="info-line"><span>SEND</span><strong>REV {Math.round(track.mixer.reverbSend * 100)} / DLY {Math.round(track.mixer.delaySend * 100)}</strong></div>
            <div className="info-line"><span>SCALE</span><strong>{daw.project.root} · {daw.project.scale}</strong></div>
            <div className="info-note">双击旋钮复位 · Shift 拖动精细调节 · 所有参数实时作用于下一次触发</div>
          </div>
        </div>
      )}
    </section>
  );
}
