# Realism kit (`src/play/real`)

Makes boards, pieces and controls look like physical objects: real materials, a single key light,
contact shadows and motion with weight. Small edits are enough to adopt it. Colours come from the
App.css tokens. There are no images, fonts or emojis. Under `html.lite` everything goes flat and
still, and under `prefers-reduced-motion` nothing moves.

```js
import { useReal, Dice3D, Flip3D, Disc, Sphere, Marble, Pawn, Pit, ContactShadow,
  liftAndPlace, hopAlong, dropIn, landSquash, slideWeighted, flipInPlace, knock } from '../../play/real';
```

Call `useReal()` once in any board that uses the kit. It loads `real.css`, adds the shared SVG
`<defs>` to `<body>` and starts the texture tiles. The tiles are drawn once in a Web Worker and
land about 0.1–0.25 s later. Until then, and always under lite, materials show their flat lit
colour.

Action games that play full screen are described under Client board in games/README.md
(`shell.immersive`).

## The light

The key light is at the **top left**. Highlights go top-left. Shade and shadows fall down and a
little right. Don't add a second light direction in a board.

## Materials (CSS)

Put `rl-mat` plus one material class on any element. Each material stacks light, texture and
base colour into one background.

| class | what | base token |
|---|---|---|
| `rl-wood` / `rl-wood-light` / `rl-wood-dark` | sawn timber grain | `--rl-c-wood*` (brass/edge mixes) |
| `rl-felt` / `rl-felt-blue` | card-table cloth with vignette | `--rl-c-felt`, `--rl-c-felt-blue` |
| `rl-paper` | card stock | `--rl-c-paper` |
| `rl-brass` / `rl-metal` | brushed metal with a specular band | `--rl-c-brass`, `--rl-c-metal` |
| `rl-plastic` | glossy moulded plastic, set `--rl-color` | `--rl-color` |
| `rl-glass` | tinted glass, set `--rl-color` | `--rl-color` |
| `rl-stone`, `rl-water` | slate with veins, water with caustics | `--rl-c-stone`, `--rl-c-water` |

```jsx
<div className="rl-mat rl-wood rl-frame" style={{ '--rl-frame': '12px' }}>
  <div className="rl-mat rl-felt rl-surface">…board…</div>
</div>
```

- To change the grain scale, set `--rl-tex-size: 180px 180px` on the element.
- `rl-overlay` (on a positioned element) lays light and paper tooth over art that is already
  painted, such as SVG card faces. To use another texture, set `--rl-ov-tex: var(--rl-tex-grain)`.

## Light and shadow (CSS)

These classes can be combined. Each one fills one slot of a shared `box-shadow` list.

- `rl-bevel`, `rl-bevel-lg`: raised edge, lit top-left.
- `rl-recess`: cut into the surface (wells, slots, input fields on a board).
- `rl-rim`: thin top-edge highlight.
- `rl-contact`, `rl-drop`, `rl-float`: shadow where it touches, resting, lifted.
- `rl-edge`: visible thickness, with `--rl-depth` (default 4px) in a darker `--rl-edge-c`.
- `rl-ground`: a soft ellipse element to put under a piece, with no blur filter.
- `rl-engrave`, `rl-emboss`: text cut into or raised from the surface.

## Physical objects (CSS)

- `rl-frame` + child `rl-surface`: a wooden rim around an inset playing surface.
- `rl-disc`: a glossy counter or checker with thickness and a groove. Set `--rl-color`.
- `rl-ball`, `rl-marble`: a sphere and a glass marble. Set `--rl-color`.
- `rl-pit`: a hole or cup. `--rl-pit-c` sets the floor colour.
- `rl-tile`: a thick tile (2048, letters, rummy). Set `--rl-color` and `--rl-depth`.
- `rl-key` (+ `rl-key-brass`): a key cap or push button that sinks onto its edge when pressed.
  Put it on `<button>`.
- `rl-plaque`: an engraved name plate. Use it with `rl-mat rl-brass` or `rl-mat rl-wood-dark`.
- `rl-card`: card-stock edge and shadow for a card wrapper.

## SVG (shared ids, sized to each shape)

`fill="url(#rl-sheen)"` lights flat shapes. `#rl-dome` lights round ones. `#rl-spec` is a
highlight. `#rl-contact` is a ground shadow. `#rl-recess` is a cut-in surface. `#rl-glass` is
light passing through. `stroke="url(#rl-rim)"` gives a bevelled edge, and `#rl-rim-in` gives the
lip of a hole. `filter="url(#rl-drop)"` and `#rl-inset` are for **static** shapes only. Tiled
textures at 1 unit = 1 px are `url(#rl-pat-grain|fibre|paper|brush|stone|water|speck)`.

To draw a lit object, draw the shape in its colour, then draw the same shape again with an
overlay fill:

```jsx
<rect x={0} y={0} width={100} height={100} style={{ fill: 'var(--rl-c-wood)' }} />
<rect x={0} y={0} width={100} height={100} fill="url(#rl-pat-grain)" />
<Sheen x={0} y={0} width={100} height={100} />
```

To scale a texture to your own viewBox, put a `TexturePattern` in your `<defs>`:
`<TexturePattern id="c4-wood" name="grain" tile={60} base="var(--rl-c-wood)" />` then
`fill="url(#c4-wood)"`.

Piece components take user units and one colour (a token or `var()`):

```jsx
<Disc cx={x} cy={y} r={18} color="var(--bad)" />              // checker, coin, reversi disc
<Disc … groove={false} rimColor="…" depth={2} />               // carrom coin, poker chip
<Sphere cx cy r color="var(--ink)" />                          // go stone, ball, seed
<Marble cx cy r color="var(--ok)" />                           // mancala seed, glass bead
<Pawn x={footX} y={footY} size={40} color="var(--info)" />     // ludo / snakes token
<Pit cx cy r fill="…" />                                       // mancala pit, socket
<ContactShadow cx cy rx ry />                                  // shadow alone (pair with lifts)
```

## Motion (`motion.js`)

The helpers use FLIP: render the piece at its new place, then call the helper with the offset
from where it was. They use transform and opacity only, return a Promise, and resolve at once
under lite or reduced motion. `calm()` tells you which of those applies.

```js
// piece moved from (ox, oy) to (nx, ny): rises, travels on an arc, lands with a squash
liftAndPlace(pieceEl, { dx: ox - nx, dy: oy - ny, shadow: shadowEl, lift: 14 });
// ludo / snakes: hop square by square (offsets of each stop from the final square)
hopAlong(pawnEl, [{ x: -96, y: 0 }, { x: -64, y: 0 }, { x: -32, y: 0 }], { hop: 9, stepMs: 150 });
dropIn(discEl, { from: -240 });   // connect four disc, stone, card onto a pile
landSquash(el);                    // already in place: give it the weight of landing
slideWeighted(tileEl, { dx, dy }); // 2048 tile, card across the table (spring)
flipInPlace(el, { mid: () => setFace('front') });
knock(targetEl, { dx: 2, dy: 3 }); // impact / recoil
spring(220, 18)                    // → { easing: 'linear(…)', duration } for your own animations
```

CSS motion classes:

- `rl-liftable` + `.is-lifted`: selected piece rises and its shadow grows.
- `rl-land`, `rl-drop-in` (set `--rl-from: -120px` for the drop height), `rl-pop`: play once
  when the class is added. Change the React `key` to replay.
- `rl-slide`: a heavy transition for transforms.
- `rl-thud`: the board nudges when something heavy lands.
- Easing variables: `--rl-spring`, `--rl-out-back`, `--rl-heavy`, `--rl-drop-ease`.

SVG elements animate in user units. Animating SVG repaints that `<svg>`, so for long or
continuous motion, put the moving piece in its own small `<svg>` overlay or use an HTML piece.
HTML animations stay on the compositor.

## Dice3D

```jsx
<Dice3D value={4} rollKey={rollCount} size={52} />                 // tumbles when rollKey changes
<Dice3D rolling />                                                  // spins in the air while waiting
<Dice3D value={v} rollKey={k} color="var(--bad)" pip="var(--ink)" label="Rolled 4" onSettled={…} />
```

This is a solid CSS 3D cube. Opposite faces sum to seven. It turns at least two full turns,
bounces twice with its shadow, and settles with the rolled face to the front. Faces are shaded
from the top-left light using the final pose. The cube and its hop draw outside the box, so
leave about 20% of `size` free around it.

## Flip3D

```jsx
<Flip3D flipped={open} style={{ width: 62, height: 87 }}
  front={<CardFace card="QH" size={62} />} back={<CardFace faceDown size={62} />} />
```

It turns in perspective, lifts toward the viewer halfway and lands with a small overshoot.
`axis="x"` makes chits unfold top to bottom.

## Cost

Measured on the demo at 412x915, DPR 2, with Chrome CPU throttled 4x. The scene was a
full-screen felt board in a wood frame with 64 SVG discs, a die rolling every 1.1 s and a pawn
hopping.

| | result |
|---|---|
| frame rate | 59.6 fps |
| p95 frame time | 16.8 ms |
| frames over 33 ms | 1 in 5 s |
| worst single paint | 5 ms |
| idle textured screen | 0 ms of paint |
| texture build on the main thread | 3.5 ms; tiles ready after 228 ms, no long tasks |

The tiles total about 200 KB as blobs and are made once per page load.
