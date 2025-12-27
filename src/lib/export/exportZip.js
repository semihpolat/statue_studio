import { zipSync, strToU8 } from 'fflate';
import { normalizePath } from '../vfs/path.js';

/**
 * @param {Array<{ path: string, content: string }>} files
 */
export function buildZip(files) {
  const payload = {};
  for (const file of files) {
    payload[normalizePath(file.path)] = strToU8(file.content ?? '');
  }

  return zipSync(payload, { level: 0 });
}

/**
 * @param {Array<{ path: string, content: string }>} files
 * @param {string} name
 */
export function downloadZip(files, name = 'statue-project.zip') {
  const zipped = buildZip(files);
  const blob = new Blob([zipped], { type: 'application/zip' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}
