import { normalizePath } from '../vfs/path.js';

export function buildRouteCandidates(files) {
  const candidates = new Set();
  const contentRoutes = new Set();

  for (const file of files ?? []) {
    const path = normalizePath(file.path);

    if (path.startsWith('src/routes/') && path.endsWith('/+page.svelte')) {
      const relative = path.slice('src/routes/'.length, -'/+page.svelte'.length);
      if (!relative) {
        candidates.add('/');
      } else if (!relative.includes('[')) {
        candidates.add(`/${relative}`);
      }
    }

    if (path.startsWith('content/') && path.endsWith('.md')) {
      const relative = path.slice('content/'.length, -'.md'.length);
      if (!relative) {
        contentRoutes.add('/');
      } else {
        contentRoutes.add(`/${relative}`);
      }
    }
  }

  for (const route of contentRoutes) {
    candidates.add(route);
  }

  return Array.from(candidates).sort((a, b) => a.localeCompare(b));
}
