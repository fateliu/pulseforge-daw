import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { DawApi } from './useDaw';
import { Knob } from './Knob';
import { SpectrumVisualizer } from '../visualizers/spectrum';
import { ScopeVisualizer } from '../visualizers/oscilloscope';
import { beatsToSeconds, formatBarBeat, formatTimecode, SCALE_LABELS, NOTE_NAMES } from '../model/musicTheory';
import type { ScaleName } from '../model/types';

const SHORTCUTS: readonly (readonly [string, string])[] = [
  ['Space', '播放 / 停止'],
  ['Z S X D C V G B H N J M', '低八度演奏（C3 起）'],
  ['Q 2 W 3 E R 5 T 6 Y 7 U', '高八度演奏'],
  ['[ / ]', '整体移调 -12 / +12 半音'],
  ['1 – 6', '选择轨道'],
  ['Ctrl + Z / Ctrl + Y', '撤销 / 重做'],
  ['Delete', '删除选中音符'],
  ['Shift + 拖拽', '框选批量选中音符'],
  ['拖动右侧边缘', '改变音符时值'],
  ['双击旋钮', '参数复位'],
  ['Shift + 拖动旋钮', '精细调节'],
];

export function TransportBar({ daw }: { daw: DawApi }): ReactElement {
  const barsRef = useRef<HTMLCanvasElement>(null);
  const waterfallRef = useRef<HTMLCanvasElement>(null);
  const scopeRef = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef<HTMLCanvasElement>(null);
  const meterRef = useRef<HTMLDivElement>(null);
  const dBRef = useRef<HTMLSpanElement>(null);
  const [showHelp, setShowHelp] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!barsRef.current || !waterfallRef.current || !scopeRef.current || !phaseRef.current) return;
    const spectrum = new SpectrumVisualizer(barsRef.current, waterfallRef.current);
    const scope = new ScopeVisualizer(scopeRef.current, phaseRef.current);
    const sampleRate = daw.engine.audioContext.sampleRate;
    let frameSkip = 0;
    const unsubscribe = daw.frameBus.subscribe((frame) => {
      frameSkip = (frameSkip + 1) % 2;
      if (frameSkip === 0) {
        spectrum.draw(frame.spectrum, sampleRate, frame.playing);
        scope.draw(frame.waveform, frame.left, frame.right, frame.playing);
      }
      if (meterRef.current) {
        const peak = Math.min(1, frame.masterPeak);
        meterRef.current.style.transform = `scaleX(${Math.max(0.02, peak)})`;
        meterRef.current.style.background =
          peak > 0.92
            ? 'linear-gradient(to right, #10b981 0%, #f59e0b 60%, #ef4444 100%)'
            : 'linear-gradient(to right, #0e7490 0%, #10b981 45%, #f59e0b 100%)';
      }
      if (dBRef.current) {
        const db = frame.masterPeak > 0.00001 ? 20 * Math.log10(frame.masterPeak) : -60;
        dBRef.current.textContent = `${db > -60 ? db.toFixed(1) : '-∞'} dB`;
      }
    });
    return unsubscribe;
  }, [daw.frameBus, daw.engine]);

  const seconds = beatsToSeconds(daw.position, daw.project.bpm);
  const length = daw.project.bars * daw.project.beatsPerBar;

  return (
    <header className="topbar">
      <div className="brand">
        <div className="brand-mark">
          <span className="pulse-dot" />
          <span className="brand-name">PULSEFORGE</span>
        </div>
        <div className="brand-sub">声澜工作站 <em>v1.0</em></div>
        <div className="demo-list">
          {daw.demos.map((demo, index) => (
            <button
              key={demo.id}
              type="button"
              className={`demo-btn ${daw.project.id === demo.id ? 'is-active' : ''}`}
              onClick={() => daw.loadDemo(demo.id)}
              title={`载入 ${demo.label}`}
            >
              <span className="demo-index">0{index + 1}</span>
              <span className="demo-text">
                <strong>{demo.label}</strong>
                <small>{demo.sub}</small>
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          className="demo-cta"
          onClick={() => {
            if (daw.playing) daw.stop();
            void daw.play(0);
          }}
          title="一键播放当前 Demo（首次交互解锁音频）"
        >
          ▶ 播放 DEMO
        </button>
      </div>

      <div className="transport">
        <div className="transport-row">
          <button
            type="button"
            className={`transport-btn play ${daw.playing ? 'is-on' : ''}`}
            onClick={() => void daw.toggleTransport()}
            title="播放 / 停止（空格）"
          >
            {daw.playing ? '■' : '▶'}
          </button>
          <button
            type="button"
            className={`transport-btn rec ${daw.recording ? 'is-on' : ''}`}
            onClick={() => daw.setRecording(!daw.recording)}
            title="实时录音：键盘演奏写入当前轨道"
          >
            ●
          </button>
          <button type="button" className="transport-btn small" onClick={daw.undo} disabled={!daw.canUndo} title="撤销 Ctrl+Z">
            ↶
          </button>
          <button type="button" className="transport-btn small" onClick={daw.redo} disabled={!daw.canRedo} title="重做 Ctrl+Y">
            ↷
          </button>
          <div className="time-display">
            <div className="bar-beat">{formatBarBeat(daw.position, daw.project.beatsPerBar)}</div>
            <div className="timecode">{formatTimecode(seconds)}</div>
          </div>
        </div>
        <div className="transport-row controls">
          <label className="field">
            <span>BPM</span>
            <input
              type="number"
              min={40}
              max={240}
              value={daw.project.bpm}
              onChange={(event) => daw.setBpm(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>KEY</span>
            <select value={daw.project.root} onChange={(event) => daw.setRoot(Number(event.target.value))}>
              {NOTE_NAMES.map((name, index) => (
                <option key={name} value={index}>{name}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>SCALE</span>
            <select
              value={daw.project.scale}
              onChange={(event) => daw.setScale(event.target.value as ScaleName)}
            >
              {Object.entries(SCALE_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
          <Knob
            label="SWING"
            value={daw.project.swing}
            min={0}
            max={1}
            step={0.01}
            size={40}
            color="#f59e0b"
            defaultValue={0}
            format={(v) => `${Math.round(v * 100)}%`}
            onChange={daw.setSwing}
            onGestureStart={() => daw.beginEdit('swing')}
            onGestureEnd={daw.endEdit}
          />
          <div className="length-readout">
            <span>LEN</span>
            <strong>{daw.project.bars} BAR</strong>
          </div>
        </div>
      </div>

      <div className="visualizers">
        <div className="viz-cell spectrum-cell">
          <span className="viz-label">FFT 96B · WATERFALL</span>
          <canvas ref={barsRef} className="viz-canvas viz-bars" />
          <canvas ref={waterfallRef} className="viz-canvas viz-waterfall" />
        </div>
        <div className="viz-cell scope-cell">
          <span className="viz-label">DUAL SCOPE · LISSAJOUS</span>
          <canvas ref={scopeRef} className="viz-canvas viz-scope" />
          <canvas ref={phaseRef} className="viz-canvas viz-phase" />
        </div>
      </div>

      <div className="actions">
        <div className="action-row">
          <button type="button" className="action-btn accent" onClick={() => void daw.exportWav()} disabled={daw.exporting !== null}>
            {daw.exporting === null ? '⤓ EXPORT WAV' : `RENDER ${Math.round(daw.exporting * 100)}%`}
          </button>
          <button type="button" className="action-btn" onClick={daw.saveProject} title="保存工程 JSON">SAVE</button>
          <button type="button" className="action-btn" onClick={() => fileRef.current?.click()} title="载入工程 JSON">LOAD</button>
          <button type="button" className="action-btn" onClick={() => setShowHelp(true)} title="快捷键与操作说明">?</button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            hidden
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (!file) return;
              void file.text().then((text) => daw.importProject(text));
              event.target.value = '';
            }}
          />
        </div>
        {daw.exporting !== null && (
          <div className="export-progress"><div style={{ width: `${daw.exporting * 100}%` }} /></div>
        )}
        <div className="master-strip">
          <Knob
            label="MASTER"
            value={daw.project.master.volume}
            min={0}
            max={1}
            step={0.01}
            size={52}
            color="#10b981"
            defaultValue={0.72}
            format={(v) => `${Math.round(v * 100)}`}
            onChange={(volume) => daw.updateMaster({ volume })}
            onGestureStart={() => daw.beginEdit('master volume')}
            onGestureEnd={daw.endEdit}
          />
          <Knob
            label="DRIVE"
            value={daw.project.master.drive}
            min={0}
            max={1}
            step={0.01}
            size={40}
            color="#f59e0b"
            defaultValue={0.12}
            format={(v) => `${Math.round(v * 100)}`}
            onChange={(drive) => daw.updateMaster({ drive })}
            onGestureStart={() => daw.beginEdit('master drive')}
            onGestureEnd={daw.endEdit}
          />
          <div className="vu">
            <span className="vu-label">MASTER VU</span>
            <div className="vu-track"><div ref={meterRef} className="vu-fill" /></div>
            <span ref={dBRef} className="vu-db">-∞ dB</span>
          </div>
        </div>
      </div>
      <div className="status-line">
        <span className={`status-led ${daw.playing ? 'on' : ''}`} />
        {daw.playing ? 'PLAYING' : 'STANDBY'} · {daw.project.name} · {daw.selectedTrack.name} · 位置 {daw.position.toFixed(2)} / {length} BEAT
        {daw.transpose !== 0 && <strong className="transpose-tag">TRANS {daw.transpose > 0 ? '+' : ''}{daw.transpose}</strong>}
      </div>

      {showHelp && (
        <div className="modal-backdrop" onClick={() => setShowHelp(false)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h3>PULSEFORGE · 操作速查</h3>
            <ul>
              {SHORTCUTS.map(([keys, action]) => (
                <li key={keys}><kbd>{keys}</kbd><span>{action}</span></li>
              ))}
            </ul>
            <p className="modal-note">钢琴卷帘：左键画音符，拖动移动，拖右缘改时值，右键删除，Shift+拖拽框选。自动化轨：点击加点，拖动调值，右键删点。</p>
            <button type="button" className="action-btn" onClick={() => setShowHelp(false)}>关闭</button>
          </div>
        </div>
      )}
    </header>
  );
}
