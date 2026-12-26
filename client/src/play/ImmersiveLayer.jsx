// The only chrome of an immersive game: a small Pause button, the pause sheet and, when the
// window is not yet full screen, how to get there.
import { useEffect, useRef, useState } from 'react';
import { useAudio } from '../context/AudioContext';
import useModalA11y from '../hooks/useModalA11y';
import useBackClosable from '../hooks/useBackClosable';
import { getEffectsVolume, setEffectsVolume } from './feel/sound';
import { isInstalledApp } from '../utils/phoneLayout';
import { useLang } from '../i18n';
import { STRINGS } from './immersive';
import './immersive.css';

const HINT_KEY = 'khelo_fs_hint_seen';
const HINT_TIMES = 3;
const HINT_MS = 3000;

export default function ImmersiveLayer({ imm, onLeave }) {
  const s = STRINGS[useLang()] || STRINGS.en;
  const [hint, setHint] = useState(false);
  const iosHint = imm.playing && !imm.supported && !isInstalledApp();
  // The hint can sit over a timer or score, so it is shown only on the first few games, for 3 seconds,
  // and goes at the first touch. The pause sheet keeps the Full screen button.
  useEffect(() => {
    if (!imm.playing) return undefined;
    let seen = 0;
    try { seen = Number(localStorage.getItem(HINT_KEY)) || 0; } catch { /* private mode */ }
    if (seen >= HINT_TIMES) return undefined;
    try { localStorage.setItem(HINT_KEY, String(seen + 1)); } catch { /* private mode */ }
    setHint(true);
    const off = () => setHint(false);
    // Hide after the touch ends, so a tap on the hint itself still reaches the full-screen handler.
    const onUp = () => setTimeout(off, 0);
    const i = setTimeout(off, HINT_MS);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => { clearTimeout(i); window.removeEventListener('pointerup', onUp); setHint(false); };
  }, [imm.playing]);
  if (!imm.playing) return null;
  return (
    <>
      <button type="button" className="imm-pause" onClick={imm.openSheet} aria-label={s.pause} title={s.pause}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor" /><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor" /></svg>
      </button>
      {imm.supported && !imm.fs && !imm.optedOut && !imm.sheet && hint ? <button type="button" className="imm-tap">{s.tap}</button> : null}
      {iosHint && hint ? <div className="imm-hint" role="status">{s.addHome}</div> : null}
      {imm.sheet ? <PauseSheet s={s} imm={imm} onLeave={onLeave} /> : null}
    </>
  );
}

function PauseSheet({ s, imm, onLeave }) {
  const panel = useRef(null);
  const { isMuted, toggleMute } = useAudio();
  const [effects, setEffects] = useState(() => getEffectsVolume() > 0);
  const before = useRef(getEffectsVolume() || 0.7);
  const soundOn = effects || !isMuted;
  const toggleSound = () => {
    if (soundOn) {
      if (getEffectsVolume() > 0) before.current = getEffectsVolume();
      setEffectsVolume(0);
      if (!isMuted) toggleMute();
    } else {
      setEffectsVolume(before.current);
      if (isMuted) toggleMute();
    }
    setEffects(!soundOn);
  };
  const leave = () => { imm.closeSheet(); onLeave(); };
  useModalA11y(panel, imm.resume);
  useBackClosable(true, leave);
  return (
    <div className="imm-scrim" role="dialog" aria-modal="true" aria-label={s.paused}>
      <div className="imm-sheet" ref={panel}>
        <b>{s.paused}</b>
        <button type="button" className="btn btn-primary" onClick={imm.resume}>{s.resume}</button>
        <button type="button" className="btn btn-secondary" onClick={toggleSound} aria-pressed={soundOn}>{soundOn ? s.soundOn : s.soundOff}</button>
        {imm.supported ? (
          <button type="button" className="btn btn-secondary" onClick={imm.fs ? imm.optOut : imm.enter}>{imm.fs ? s.exitFs : s.enterFs}</button>
        ) : null}
        <button type="button" className="btn btn-ghost" onClick={leave}>{s.leave}</button>
      </div>
    </div>
  );
}
