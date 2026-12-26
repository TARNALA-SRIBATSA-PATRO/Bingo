// Full-screen sheet (large panel on desktop) that loads a game's board, rules and tutorial script
// and plays it. Back, Escape and the close button all close it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { loadGame, gameName } from '../catalog';
import useBackClosable from '../../hooks/useBackClosable';
import useModalA11y from '../../hooks/useModalA11y';
import { stopSpeech } from './speech.js';
import { loadTutorial } from './load.js';
import { say } from './copy.js';
import TutorialPlayer from './TutorialPlayer.jsx';
import './TutorialPlayer.css';

export default function TutorialSheet({ gameId, lang = 'en', onClose, autoPlay = true, loader }) {
  const panelRef = useRef(null);
  const [data, setData] = useState(null); // { game, script }
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const close = useCallback(() => { stopSpeech(); onClose?.(); }, [onClose]);

  useBackClosable(true, close);
  useModalA11y(panelRef, close, true);

  useEffect(() => {
    let alive = true;
    const load = loader || ((id) => Promise.all([loadGame(id), loadTutorial(id)]).then(([game, script]) => ({ game, script })));
    load(gameId)
      .then((d) => { if (alive) { if (d && d.game && d.script) setData(d); else setFailed(true); } })
      .catch((err) => { console.warn('[tutorial] load failed', err); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [gameId, attempt, loader]);

  // The loading view is replaced by the player: keep the keyboard inside the sheet.
  useEffect(() => {
    const panel = panelRef.current;
    if (data && panel && !panel.contains(document.activeElement)) panel.querySelector('button:not([disabled])')?.focus({ preventScroll: true });
  }, [data]);

  let name = gameId;
  try { name = gameName(gameId, lang) || gameId; } catch { /* catalog not ready */ }
  if (data?.game?.meta?.name) name = data.game.meta.name[lang] || data.game.meta.name.en || name;

  return (
    <div className="tutp-sheet" role="dialog" aria-modal="true" aria-labelledby="tutp-title" onClick={close}>
      <div className="tutp-panel" ref={panelRef} onClick={(e) => e.stopPropagation()}>
        {data ? (
          <TutorialPlayer script={data.script} game={data.game} gameId={gameId} gameName={name} lang={lang} onClose={close} autoPlay={autoPlay} />
        ) : (
          <div className="tutp-state" role="status">
            <h2 id="tutp-title" className="tutp-title">{say('title', lang, { game: name })}</h2>
            <p>{failed ? say('failed', lang) : say('loading', lang)}</p>
            <div className="tutp-open">
              {failed ? <button type="button" className="tutp-replay" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{say('retry', lang)}</button> : null}
              <button type="button" className="tutp-speed" onClick={close}>{say('close', lang)}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
