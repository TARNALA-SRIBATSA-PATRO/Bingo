# Khel Mandi brand mark (v5)

The mark is a marigold die flying right. Its three pips are set as a play arrow, and motion streaks
trail it in the other three ludo colours (coral, green and sky). There are no letters in it, so it
survives a name or language change. The colours are the App.css tokens: `--brass`, `--brass-deep`,
`--brass-ink`, `--bad`, `--ok`, `--info`, and `--bg` with a violet glow for the tile.

## Why this design

Top game icons share a few traits:

- One bold, toy-like silhouette.
- One hero colour on a contrasting ground, with a little gloss and depth.
- A tilt or motion that says "play".
- No thin lines and no text.
- A shape that survives circle, squircle and teardrop masks.

A die is the universal cue for Indian family games (ludo, chaupar, saanp-seedhi). The flying
treatment and the play-arrow pips make it ownable. It avoids the crown, board and pawn look common
in ludo apps, and the four-colour play look of app stores.

Other concepts were tried and rejected:

- A "K" spelled in pips: it did not read as a K.
- A खे monogram: it was tied to the old name.
- A four-colour ludo cross: it looked medical or too close to a store icon.

## Source and generation

- Geometry: `tools/brand/mark.mjs`. This is the single source of the mark.
- Generator: `node tools/make-icons.mjs [--preview <dir>]`. It needs the client devDependencies
  `@resvg/resvg-js` and `harfbuzzjs`.
- Wordmark: Baloo 2 ExtraBold (SIL OFL 1.1, `tools/brand/fonts/`), outlined to paths in
  `client/src/components/brandWordmark.js`. No font ships. To rename, edit `NAMES` in the generator
  and re-run. BrandLogo falls back to plain text when the translated name has no outline.
- In-app: `BrandMark` and `BrandLogo` (`client/src/components/BrandLogo.jsx`) and the canvas
  `drawBrandMark` (`client/src/utils/brandMark.js`) redraw the same numbers.

## Files

- `client/public/favicon-v5.svg`. This is the die alone, because the streaks are too fine at 16 px.
- `client/public/favicon.ico`, with 16, 32 and 48 px sizes.
- `client/public/icons/`:
  - `icon-v5-{48,72,96,128,144,152,192,256,384,512}.png`
  - `icon-v5-maskable-{192,512}.png`, with the art at 80 % (the safe zone).
  - `icon-v5-monochrome-512.png`
  - `apple-touch-icon-v5.png` (180 px)
  - `favicon-v5-{32,48}.png`
- `client/public/og-image-v5.png`: 1200 x 630, with the name in English and Hindi.
- `client/public/manifest-v5.json` and `admin-manifest-v5.json` are new. The older manifests now
  point at the v5 icons too, so installed apps refresh. The v4 files stay in place.
- `tools/brand/khel-mandi-mark.svg`: the master, full-bleed at 512.

## Android (TWA) adaptive icon

All three layers are in `tools/brand/android/`, at 432 px, which is 108 dp at xxxhdpi. The art sits
at 60 % of the canvas, inside the 66 dp safe circle.

| Layer | Files |
| --- | --- |
| Foreground | `ic_launcher_foreground.png` and `ic_launcher_foreground.svg` (transparent) |
| Background | `ic_launcher_background.png` (indigo gradient) |
| Monochrome | `ic_launcher_monochrome.png` (Android 13 and later themed icons) |
