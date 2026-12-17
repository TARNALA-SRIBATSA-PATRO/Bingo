// Lets node:test import the app's source files directly: Vite resolves extensionless relative
// imports ('./settings'), Node does not, so a relative specifier without an extension retries
// with .js. JSX files are not supported (they need a compiler); only plain .js utils are tested.
// Used as `node --import ./test/register.mjs --test test/`.
import * as mod from 'node:module';

const needsJs = (specifier, err) =>
  err?.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(specifier) && !/\.[cm]?js(on)?$/.test(specifier);

if (typeof mod.registerHooks === 'function') {
  // Node 22.15+ / 23.5+: synchronous in-thread hooks.
  mod.registerHooks({
    resolve(specifier, context, next) {
      try { return next(specifier, context); } catch (err) {
        if (needsJs(specifier, err)) return next(`${specifier}.js`, context);
        throw err;
      }
    }
  });
} else {
  // Node 20: off-thread hooks.
  mod.register('./resolve-hooks.mjs', import.meta.url);
}
