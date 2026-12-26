// The server's view of this device's progress, with the last copy kept for offline use.
import { useEffect, useState } from 'react';
import { getDeviceId } from '../utils/identity';

const KEY = 'khelo_progress_v1';
const FRAME_KEY = 'khelo_frame';
const CHANGE = 'khelo:progress-view';

export function cached() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    return v && typeof v === 'object' ? v : { progress: null, seen: 0 };
  } catch {
    return { progress: null, seen: 0 };
  }
}

export function keep(value) {
  try { localStorage.setItem(KEY, JSON.stringify(value)); } catch {}
  window.dispatchEvent(new Event(CHANGE));
}

export async function fetchProgress() {
  try {
    const res = await fetch(`/api/progress?deviceId=${encodeURIComponent(getDeviceId())}`);
    const body = await res.json();
    return body?.success ? body.progress : null;
  } catch {
    return null;
  }
}

export function chosenFrame() {
  try { return localStorage.getItem(FRAME_KEY) || 'plain'; } catch { return 'plain'; }
}
export function chooseFrame(id) {
  try { localStorage.setItem(FRAME_KEY, id); } catch {}
}

export function useProgress() {
  const [value, setValue] = useState(() => cached().progress);
  useEffect(() => {
    const sync = () => setValue(cached().progress);
    window.addEventListener(CHANGE, sync);
    sync();
    return () => window.removeEventListener(CHANGE, sync);
  }, []);
  return value;
}
