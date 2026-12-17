import { useEffect } from 'react';
import '../styles/fixedScreen.css';

// While a game screen (setup or play) is open, html gets screen-fixed. On phones the CSS then fits
// the screen to the visible viewport and the page itself never scrolls; only sheets scroll inside.
// Pass false to leave the page scrolling (the home page in a browser tab keeps its sections below).
export default function useFixedScreen(enabled = true) {
  useEffect(() => {
    if (!enabled) return undefined;
    const root = document.documentElement;
    root.classList.add('screen-fixed');
    return () => root.classList.remove('screen-fixed');
  }, [enabled]);
}
