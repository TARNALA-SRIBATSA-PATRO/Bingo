// Full screen for immersive games (play/immersive.js): follows the room's status, pauses when full
// screen is lost, keeps the screen awake only while running and leaves full screen at game over,
// leave and Back.
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import {
  PAUSE_EVENT, RESUME_EVENT, isImmersive, orientationFor, initialState, reduce, shouldKeepAwake,
  fullscreenElement, fullscreenSupported, enterFullscreen, exitFullscreen, takeAppExit,
  lockOrientation, unlockOrientation,
} from './immersive';

// Deferred so that React's mount, unmount, mount in development does not drop full screen.
let leaving = 0;

export default function useImmersive({ gameId, meta, status, runOver, blocked }) {
  const enabled = isImmersive(gameId, meta?.shell);
  const playing = enabled && status === 'playing';
  const active = enabled && (status === 'playing' || status === 'finished');
  const [state, dispatch] = useReducer(reduce, initialState, (s) => ({ ...s, fs: Boolean(fullscreenElement()) }));
  const supported = fullscreenSupported();
  const live = useRef({});
  live.current = { playing, state, status };

  const enter = useCallback(() => {
    enterFullscreen();
  }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    clearTimeout(leaving);
    const onChange = () => {
      if (fullscreenElement()) {
        takeAppExit();
        lockOrientation(orientationFor(meta));
        dispatch({ type: 'fs-enter' });
      } else {
        unlockOrientation();
        dispatch({ type: 'fs-exit', byApp: takeAppExit(), playing: live.current.playing });
      }
    };
    // Start and Play again are the user gestures the browser asks for.
    const onClick = (e) => {
      if (e.target.closest?.('.room-wait .btn-primary, .room-result [data-primary]')) enterFullscreen();
    };
    // Joined by link, or reloaded: the first touch on the game takes it full screen.
    const onPointerUp = (e) => {
      const l = live.current;
      if (l.playing && !l.state.optedOut && !l.state.sheet && e.target.closest?.('.room-board, .imm-tap')) enterFullscreen();
    };
    document.addEventListener('fullscreenchange', onChange);
    document.addEventListener('webkitfullscreenchange', onChange);
    document.addEventListener('click', onClick, true);
    document.addEventListener('pointerup', onPointerUp, true);
    if (fullscreenElement()) lockOrientation(orientationFor(meta));
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      document.removeEventListener('webkitfullscreenchange', onChange);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('pointerup', onPointerUp, true);
      leaving = setTimeout(() => { unlockOrientation(); exitFullscreen(); }, 0);
    };
  }, [enabled, meta]);

  // Game over: out of full screen (the result card still covers the whole window).
  const wasPlaying = useRef(false);
  useEffect(() => {
    if (status === 'playing') { wasPlaying.current = true; return; }
    if (status === 'finished' && enabled && wasPlaying.current) {
      wasPlaying.current = false;
      dispatch({ type: 'game-over' });
      exitFullscreen();
    }
  }, [status, enabled]);

  useEffect(() => {
    if (!active) return undefined;
    const root = document.documentElement;
    root.classList.add('immersive-on');
    return () => root.classList.remove('immersive-on');
  }, [active]);

  const paused = playing && (state.sheet || blocked);
  const wasPaused = useRef(false);
  useEffect(() => {
    if (paused === wasPaused.current) return;
    wasPaused.current = paused;
    window.dispatchEvent(new Event(paused ? PAUSE_EVENT : RESUME_EVENT));
    // The runner board pauses and resumes through its own buttons.
    document.querySelector(paused ? '.room-board .rn-pause' : '.room-board .rn-go')?.click();
  }, [paused]);

  const [hidden, setHidden] = useState(() => document.visibilityState === 'hidden');
  useEffect(() => {
    const on = () => setHidden(document.visibilityState === 'hidden');
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  const awake = shouldKeepAwake({ playing, paused, hidden, runOver });
  useEffect(() => {
    if (!awake || !navigator.wakeLock) return undefined;
    let lock = null;
    let off = false;
    navigator.wakeLock.request('screen').then((l) => {
      if (off) l.release().catch(() => {}); else lock = l;
    }).catch(() => {});
    return () => { off = true; lock?.release().catch(() => {}); };
  }, [awake]);

  const openSheet = useCallback(() => dispatch({ type: 'pause', playing: live.current.playing }), []);
  const resume = useCallback(() => {
    if (!live.current.state.optedOut) enterFullscreen();
    dispatch({ type: 'resume' });
  }, []);
  const closeSheet = useCallback(() => dispatch({ type: 'resume' }), []);
  const optOut = useCallback(() => { dispatch({ type: 'opt-out' }); exitFullscreen(); }, []);
  // Back: the first press pauses (true: handled), the next goes on to leaving.
  const onBack = useCallback(() => {
    if (!live.current.playing || live.current.state.sheet) return false;
    dispatch({ type: 'pause', playing: true });
    return true;
  }, []);

  return {
    enabled, active, playing, supported,
    fs: state.fs, sheet: playing && state.sheet, optedOut: state.optedOut,
    enter, openSheet, resume, closeSheet, optOut, onBack,
  };
}
