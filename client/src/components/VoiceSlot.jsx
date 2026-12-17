import { lazy, Suspense } from 'react';
import { useGame } from '../context/GameContext';

// Where a voice control goes on the room pages. Everything voice related loads on demand from
// VoiceButton.jsx, and the WebRTC engine only when a player turns voice on, so nothing here grows
// the main bundle. Nothing renders in bot games (disguised quick matches included), in rooms with
// chat off, or in browsers without microphone and WebRTC support.
const VoiceButton = lazy(() => import('./VoiceButton.jsx'));

const supported = typeof window !== 'undefined'
  && typeof window.RTCPeerConnection === 'function'
  && Boolean(typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
  // A page served with Permissions-Policy microphone=() can never use the mic: hide voice there.
  && !(typeof document !== 'undefined' && document.featurePolicy && document.featurePolicy.allowsFeature
    && !document.featurePolicy.allowsFeature('microphone'));

// part: "toggle" (mic switch and menu, header) | "talk" (hold to talk, by the player's own chip)
export default function VoiceSlot({ part = 'toggle', className = '' }) {
  const game = useGame();
  const room = game && game.roomData;
  if (!supported || !room || room.isBot || !game.playerId || (room.settings && room.settings.chat === false)) return null;
  return (
    <Suspense fallback={null}>
      <VoiceButton part={part} className={className} />
    </Suspense>
  );
}
