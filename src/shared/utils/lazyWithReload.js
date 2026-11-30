import { lazy } from 'react';

const FLAG = 'chunk_reload_at';

/**
 * React.lazy that survives a deploy. Hashed chunk names change on every
 * build, so a tab opened before a deploy asks for files that no longer exist
 * (Cloudflare Pages answers with index.html and the import fails). Reload
 * once to pick up the new build; if it fails again soon after, surface the
 * error instead of looping.
 */
export function lazyWithReload(importer) {
  return lazy(() =>
    importer().catch((err) => {
      let last = 0;
      try { last = Number(sessionStorage.getItem(FLAG) || 0); } catch { /* storage blocked */ }
      if (Date.now() - last > 10_000) {
        try { sessionStorage.setItem(FLAG, String(Date.now())); } catch { /* storage blocked */ }
        window.location.reload();
        return new Promise(() => {}); // keep Suspense fallback until reload
      }
      throw err;
    }),
  );
}
