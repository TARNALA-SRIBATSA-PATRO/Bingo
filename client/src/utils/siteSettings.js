import { useEffect, useState } from 'react';

// Site settings the owner sets in the admin panel (server/siteSettings.js), fetched once per page load.
let cache = null;
let pending = null;

function load() {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch('/api/site')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { cache = { contactEmail: typeof j?.contactEmail === 'string' ? j.contactEmail : '' }; return cache; })
      .catch(() => { pending = null; return { contactEmail: '' }; });
  }
  return pending;
}

export function useSiteSettings() {
  const [s, setS] = useState(cache || { contactEmail: '' });
  useEffect(() => {
    let live = true;
    load().then((v) => { if (live) setS(v); });
    return () => { live = false; };
  }, []);
  return s;
}
