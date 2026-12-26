// Entry point for game tutorials ("how to play" videos played by the real board).
// Light on purpose: the player, its CSS and each game's script load only when opened.
//
//   import { TutorialButton } from '../play/tutorial';
//   <TutorialButton gameId={id} />            renders nothing for a game without tutorial.js
//
//   import { openTutorial, hasTutorial } from '../play/tutorial';
//   openTutorial('ludo', 'hi');                 opens the sheet from anywhere (own React root)
import { lazy, Suspense, createElement, useState } from 'react';
import { hasTutorial } from './load.js';
import { say } from './copy.js';
import { useLang } from '../../i18n';

export { hasTutorial, loadTutorial } from './load.js';
export const TutorialSheet = lazy(() => import('./TutorialSheet.jsx'));

const h = createElement;
const PlayIcon = () => h('svg', { width: 18, height: 18, viewBox: '0 0 24 24', 'aria-hidden': 'true' },
  h('circle', { cx: 12, cy: 12, r: 9.5, fill: 'none', stroke: 'currentColor', strokeWidth: 2 }),
  h('path', { d: 'M10 8.2v7.6l6-3.8z', fill: 'currentColor' }));

// A button that opens the tutorial sheet. `children` replaces the default icon; `withLabel` shows
// the text next to the icon.
export function TutorialButton({ gameId, className = 'icon-btn', withLabel = false, lang: langProp, children }) {
  const appLang = useLang();
  const lang = langProp || appLang;
  const [open, setOpen] = useState(false);
  if (!hasTutorial(gameId)) return null;
  const label = say('open', lang);
  return h(
    'span',
    { style: { display: 'contents' } },
    h('button', { type: 'button', className, onClick: () => setOpen(true), 'aria-label': label, title: label },
      children || h(PlayIcon), withLabel ? h('span', null, label) : null),
    open ? h(Suspense, { fallback: null }, h(TutorialSheet, { gameId, lang, onClose: () => setOpen(false) })) : null
  );
}

// Imperative: opens the sheet in its own root on <body>; resolves when it closes.
let current = null;
export function openTutorial(gameId, lang = 'en') {
  if (!hasTutorial(gameId) || typeof document === 'undefined') return Promise.resolve(false);
  if (current) current.close();
  return import('react-dom/client').then(({ createRoot }) => new Promise((resolve) => {
    const host = document.createElement('div');
    host.className = 'tutp-host';
    document.body.appendChild(host);
    const root = createRoot(host);
    const close = () => {
      if (current?.root !== root) return;
      current = null;
      // Unmount after this event finishes so the sheet's cleanup runs outside React's handler.
      setTimeout(() => { root.unmount(); host.remove(); resolve(true); }, 0);
    };
    current = { root, close };
    root.render(h(Suspense, { fallback: null }, h(TutorialSheet, { gameId, lang: lang === 'hi' ? 'hi' : 'en', onClose: close })));
  }));
}
