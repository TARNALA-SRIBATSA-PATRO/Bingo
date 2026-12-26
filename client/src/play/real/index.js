// Realism kit entry point. Import from here in a board:
//   import { useReal, Dice3D, Flip3D, Disc, Sphere, liftAndPlace } from '../../play/real';
// useReal() builds the texture tiles and the shared SVG defs once (before first paint), and is free
// on every later call. See README.md in this folder for each helper.
import { useLayoutEffect } from 'react';
import './real.css';
import { ensureRealDefs } from './RealSvg.jsx';

export function useReal() {
  useLayoutEffect(() => { ensureRealDefs(); }, []);
}

export { ensureTextures, textureUrl, onTextures, texturesReady, TEXTURE_NAMES, TEXTURE_SIZE } from './textures.js';
export { ensureRealDefs, useTextureUrl, TexturePattern, ContactShadow, Sphere, Marble, Disc, Pawn, Pit, Sheen, lighter, darker } from './RealSvg.jsx';
export { EASE, calm, spring, liftAndPlace, hopAlong, dropIn, landSquash, slideWeighted, flipInPlace, knock } from './motion.js';
export { default as Dice3D } from './Dice3D.jsx';
export { default as Flip3D } from './Flip3D.jsx';
