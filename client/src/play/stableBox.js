import { useLayoutEffect } from 'react';

// Keeps a box from shrinking while a game is in progress, so the table above or beside it
// does not jump when a hand empties, a button row hides or a message disappears.
// The box keeps the tallest height it has reached; the height is measured again when the
// window size changes or when resetKey changes (for example a new round or a new game).
export function useStableBox(ref, resetKey) {
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    let max = 0;
    let vw = window.innerWidth;
    let vh = window.innerHeight;
    el.style.minHeight = '';
    const grow = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      if (h > max) { max = h; el.style.minHeight = `${h}px`; }
    };
    const ro = new ResizeObserver(grow);
    ro.observe(el);
    const onWin = () => {
      if (window.innerWidth === vw && window.innerHeight === vh) return;
      vw = window.innerWidth; vh = window.innerHeight;
      max = 0; el.style.minHeight = '';
      grow();
    };
    window.addEventListener('resize', onWin);
    grow();
    return () => { ro.disconnect(); window.removeEventListener('resize', onWin); el.style.minHeight = ''; };
  }, [ref, resetKey]);
}
