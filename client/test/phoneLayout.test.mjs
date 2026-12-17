// Phone layout detection (src/utils/phoneLayout.js) with a mocked browser: a phone in
// "Desktop site" mode gets the phone layout; desktops, tablets and normal phones are left alone.
import { test } from 'node:test';
import assert from 'node:assert/strict';

function setup({ innerWidth, innerHeight, sw, sh, dpr, touch, ua, platform, hint, pref = 'auto' }) {
  const store = { bingo_settings_v1: JSON.stringify({ phoneLayout: pref }) };
  const styleProps = {};
  const classes = new Set();
  globalThis.localStorage = { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = v; }, removeItem: k => { delete store[k]; } };
  globalThis.sessionStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.document = {
    referrer: '',
    documentElement: {
      classList: {
        add: c => classes.add(c),
        remove: c => classes.delete(c),
        toggle: (c, on) => (on ? classes.add(c) : classes.delete(c)),
        contains: c => classes.has(c)
      },
      style: {
        setProperty: (k, v) => { styleProps[k] = v; },
        removeProperty: k => { delete styleProps[k]; },
        getPropertyValue: k => styleProps[k] || '',
        set zoom(v) { styleProps.zoom = v; },
        get zoom() { return styleProps.zoom; }
      }
    }
  };
  globalThis.window = {
    innerWidth,
    innerHeight,
    devicePixelRatio: dpr,
    screen: { width: sw, height: sh },
    matchMedia: q => ({ matches: q.includes('coarse') ? touch : false, addEventListener() {}, removeEventListener() {} }),
    navigator: {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {},
    location: { href: 'http://localhost/' },
    history: {}
  };
  Object.defineProperty(globalThis, 'navigator', {
    value: { maxTouchPoints: touch ? 5 : 0, userAgent: ua, platform, userAgentData: hint ? { platform: hint } : undefined },
    configurable: true,
    writable: true
  });
  globalThis.CustomEvent = class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  return { classes, styleProps };
}

setup({ innerWidth: 1024, innerHeight: 768, sw: 1024, sh: 768, dpr: 1, touch: false, ua: '', platform: '' });
const { applyPhoneLayout, getLayoutZoom } = await import('../src/utils/phoneLayout.js');

const DESK_UA = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const cases = [
  ['phone in desktop-site mode, real screen size', { innerWidth: 980, innerHeight: 2000, sw: 412, sh: 915, dpr: 2.6, touch: true, ua: DESK_UA, platform: 'Linux armv81' }, true],
  ['phone in desktop-site mode, spoofed screen size', { innerWidth: 980, innerHeight: 2000, sw: 980, sh: 2177, dpr: 1.1, touch: true, ua: DESK_UA, platform: 'Linux aarch64' }, true],
  ['phone in desktop-site mode, client hints only', { innerWidth: 980, innerHeight: 2000, sw: 980, sh: 2177, dpr: 1.1, touch: true, ua: DESK_UA, platform: 'Linux x86_64', hint: 'Android' }, true],
  ['phone in normal mobile mode', { innerWidth: 412, innerHeight: 915, sw: 412, sh: 915, dpr: 2.6, touch: true, ua: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) Mobile', platform: 'Linux armv81' }, false],
  ['desktop PC', { innerWidth: 1440, innerHeight: 900, sw: 1440, sh: 900, dpr: 1, touch: false, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }, false],
  ['touch Windows laptop', { innerWidth: 1280, innerHeight: 800, sw: 1280, sh: 800, dpr: 1.5, touch: true, ua: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', platform: 'Win32' }, false],
  ['Android tablet in normal mode', { innerWidth: 800, innerHeight: 1280, sw: 800, sh: 1280, dpr: 2, touch: true, ua: 'Mozilla/5.0 (Linux; Android 14) Safari', platform: 'Linux armv81' }, false],
  ['phone in desktop-site mode with the setting off', { innerWidth: 980, innerHeight: 2000, sw: 412, sh: 915, dpr: 2.6, touch: true, ua: DESK_UA, platform: 'Linux armv81', pref: 'off' }, false]
];

for (const [name, env, expected] of cases) {
  test(`phone layout: ${name}`, () => {
    const { classes, styleProps } = setup(env);
    applyPhoneLayout();
    assert.equal(classes.has('force-phone'), expected);
    if (expected) {
      const zoom = Number(styleProps['--zoom']);
      assert.ok(zoom > 1, `zoom ${zoom} is above 1`);
      assert.equal(getLayoutZoom(), zoom);
      assert.ok(classes.has('phone-420') || classes.has('phone-440'), 'phone breakpoint classes are set');
      assert.ok(!classes.has('phone-360'), 'not narrower than the phone');
    } else {
      assert.equal(styleProps['--zoom'], undefined);
    }
  });
}

test('phone layout: switching back to a desktop width clears everything', () => {
  const env = cases[0][1];
  const { classes, styleProps } = setup(env);
  applyPhoneLayout();
  assert.ok(classes.has('force-phone'));
  // Same document, new window measurements.
  Object.assign(globalThis.window, { innerWidth: 412, innerHeight: 915 });
  globalThis.navigator.userAgent = 'Mozilla/5.0 (Linux; Android 14) Mobile';
  applyPhoneLayout();
  assert.ok(!classes.has('force-phone'));
  assert.ok(![...classes].some(c => c.startsWith('phone-')));
  assert.equal(styleProps['--zoom'], undefined);
});
