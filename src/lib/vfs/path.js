export function normalizePath(input) {
  const raw = String(input ?? '').replace(/\\/g, '/');
  const parts = raw.split('/');
  const stack = [];

  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      stack.pop();
      continue;
    }
    stack.push(part);
  }

  return stack.join('/');
}

export function dirname(path) {
  const normalized = normalizePath(path);
  const idx = normalized.lastIndexOf('/');
  if (idx === -1) return '';
  return normalized.slice(0, idx);
}

export function joinPath(base, next) {
  if (!base) return normalizePath(next);
  return normalizePath(`${base}/${next}`);
}

export function isBareImport(source) {
  return !source.startsWith('.') && !source.startsWith('/') && !source.startsWith('http');
}
