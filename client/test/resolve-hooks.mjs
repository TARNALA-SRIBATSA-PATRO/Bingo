// Off-thread resolve hook for Node versions without module.registerHooks (see register.mjs):
// a relative import without an extension retries with .js.
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (err) {
    if (err?.code === 'ERR_MODULE_NOT_FOUND' && /^\.{1,2}\//.test(specifier) && !/\.[cm]?js(on)?$/.test(specifier)) {
      return next(`${specifier}.js`, context);
    }
    throw err;
  }
}
