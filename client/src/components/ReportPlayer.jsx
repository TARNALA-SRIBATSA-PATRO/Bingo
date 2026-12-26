import { useState } from 'react';
import { useGame } from '../context/GameContext';
import PlayerSafetySheet from './PlayerSafety';
import { useT } from '../i18n';
import './ReportPlayer.css';

function FlagIcon({ size = 14 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 22V4" />
      <path d="M4 4h12l-2 4 2 4H4" />
    </svg>
  );
}

// Small flag button on another player's chip in a Bingo room: report or block them
// (PlayerSafety.jsx, server/trust.js). Reports reach the admin dashboard with the player's recent
// chat lines, which the server keeps for a short time.
export default function ReportPlayerButton({ player }) {
  const t = useT();
  const { roomData, playerId } = useGame();
  const [open, setOpen] = useState(false);

  if (!player || !roomData || roomData.isBot || player.id === playerId) return null;

  return (
    <>
      <button
        type="button"
        className="report-flag"
        onClick={(e) => { e.stopPropagation(); setOpen(true); }}
        aria-label={t('trust.menuFor', { name: player.name })}
        title={t('trust.menuFor', { name: player.name })}
      >
        <FlagIcon />
      </button>
      {open && <PlayerSafetySheet kind="bingo" room={roomData.id} player={player} onClose={() => setOpen(false)} />}
    </>
  );
}
