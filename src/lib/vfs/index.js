import { MemoryVfs } from './memory.js';
import { PocketBaseVfs } from './pocketbase.js';

/**
 * @typedef {Object} VfsConfig
 * @property {'memory'|'pocketbase'} mode
 * @property {Array<{ projectId: string, path: string, content: string }>} [seed]
 * @property {string} [baseUrl]
 * @property {string} [authToken]
 */

/**
 * @param {VfsConfig} config
 */
export function createVfs(config) {
  if (!config?.mode) {
    throw new Error('createVfs requires a mode');
  }

  if (config.mode === 'pocketbase') {
    return new PocketBaseVfs({
      baseUrl: config.baseUrl,
      authToken: config.authToken
    });
  }

  return new MemoryVfs(config.seed ?? []);
}

export { MemoryVfs } from './memory.js';
export { PocketBaseVfs } from './pocketbase.js';
