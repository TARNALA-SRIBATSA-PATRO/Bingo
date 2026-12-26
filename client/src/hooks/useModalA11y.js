import { useEffect, useRef } from 'react';

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), summary, [tabindex]:not([tabindex="-1"])';

// Open dialogs, newest last: only the top one answers Escape and Tab.
const stack = [];

// Keyboard behaviour every dialog needs: focus moves into the panel when it
// opens, Tab stays inside it, Escape closes it, and focus returns to where it
// was when it closes. `active` lets a component that renders null while closed
// keep the hook call unconditional.
export default function useModalA11y(panelRef, onClose, active = true) {
  // Read through a ref, so a new callback on each render does not move focus again.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    if (!active) return undefined;
    const panel = panelRef.current;
    if (!panel) return undefined;
    const previous = document.activeElement;

    const focusables = () => Array.from(panel.querySelectorAll(FOCUSABLE)).filter(el => el.getClientRects().length > 0);
    const focusPanel = () => { panel.setAttribute('tabindex', '-1'); panel.focus({ preventScroll: true }); };
    stack.push(panel);
    // A field with autoFocus already has it; leave it there.
    if (!panel.contains(document.activeElement)) {
      const first = focusables()[0];
      if (first) first.focus({ preventScroll: true });
      else focusPanel();
    }

    const onKey = (e) => {
      if (stack[stack.length - 1] !== panel) return;
      if (e.key === 'Escape' && typeof closeRef.current === 'function') {
        e.stopPropagation();
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = focusables();
      if (items.length === 0) { e.preventDefault(); return; }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const outside = !panel.contains(document.activeElement);
      if (e.shiftKey && (document.activeElement === firstEl || outside)) { e.preventDefault(); lastEl.focus(); }
      else if (!e.shiftKey && (document.activeElement === lastEl || outside)) { e.preventDefault(); firstEl.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const at = stack.lastIndexOf(panel);
      if (at >= 0) stack.splice(at, 1);
      if (previous && typeof previous.focus === 'function' && document.contains(previous)) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [panelRef, active]);
}
