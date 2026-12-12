import type { ReactElement } from 'react';
import { useDaw } from './ui/useDaw';
import { TransportBar } from './ui/TransportBar';
import { TrackRack } from './ui/TrackRack';
import { PianoRoll } from './ui/PianoRoll';
import { DrumSequencer } from './ui/DrumSequencer';
import { SynthPanel } from './ui/SynthPanel';

export default function App(): ReactElement {
  const daw = useDaw();

  const openDrums = (): void => {
    const drumTrack = daw.tracks.find((track) => track.kind === 'drum');
    if (drumTrack && daw.selectedTrack.kind !== 'drum') daw.selectTrack(drumTrack.id);
    daw.setEditor('drums');
  };

  const openRoll = (): void => {
    if (daw.selectedTrack.kind === 'drum') {
      const melodic = daw.tracks.find((track) => track.kind !== 'drum');
      if (melodic) daw.selectTrack(melodic.id);
    }
    daw.setEditor('roll');
  };

  return (
    <div className="daw-shell">
      <TransportBar daw={daw} />
      <main className="workspace">
        <TrackRack daw={daw} />
        <section className="editor-area">
          <div className="editor-tabs">
            <button type="button" className={`tab ${daw.editor === 'roll' ? 'is-active' : ''}`} onClick={openRoll}>
              <span className="tab-icon">▤</span> PIANO ROLL
            </button>
            <button type="button" className={`tab ${daw.editor === 'drums' ? 'is-active' : ''}`} onClick={openDrums}>
              <span className="tab-icon">▦</span> DRUM MACHINE
            </button>
            <span className="editor-tabs-spacer" />
            <span className="editor-meta">
              {daw.project.bars} BAR LOOP · {daw.project.bpm} BPM · SWING {Math.round(daw.project.swing * 100)}% · {daw.project.beatsPerBar}/4
            </span>
          </div>
          <div className="editor-content">
            {daw.editor === 'drums' ? <DrumSequencer daw={daw} /> : <PianoRoll daw={daw} />}
          </div>
        </section>
      </main>
      <SynthPanel daw={daw} />
      {daw.toast && <div className="toast">{daw.toast}</div>}
    </div>
  );
}
