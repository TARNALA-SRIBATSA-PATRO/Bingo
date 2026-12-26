import { useEffect, useState } from 'react';

// Which ways a sideways scroller can still move, so it can show that there is more.
export function useMore(ref, key) {
  const [more, setMore] = useState('');
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const check = () => {
      const left = el.scrollLeft > 2;
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setMore(left && right ? 'both' : left ? 'left' : right ? 'right' : '');
    };
    check();
    el.addEventListener('scroll', check, { passive: true });
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(check);
    ro?.observe(el);
    return () => { el.removeEventListener('scroll', check); ro?.disconnect(); };
  }, [ref, key]);
  return more;
}
