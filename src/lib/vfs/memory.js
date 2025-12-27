import { normalizePath } from './path.js';

/**
 * @typedef {Object} VfsFile
 * @property {string} id
 * @property {string} projectId
 * @property {string} path
 * @property {string} content
 * @property {number} version
 */

let fileId = 1;

export class MemoryVfs {
  /** @type {Map<string, Map<string, VfsFile>>} */
  #projects = new Map();

  /**
   * @param {Array<{ projectId: string, path: string, content: string }>} [seed]
   */
  constructor(seed = []) {
    for (const file of seed) {
      this.writeFile(file.projectId, file.path, file.content);
    }
  }

  #ensureProject(projectId) {
    if (!this.#projects.has(projectId)) {
      this.#projects.set(projectId, new Map());
    }
    return this.#projects.get(projectId);
  }

  /**
   * @param {string} projectId
   * @returns {Promise<VfsFile[]>}
   */
  async listFiles(projectId) {
    const project = this.#ensureProject(projectId);
    return Array.from(project.values()).sort((a, b) => a.path.localeCompare(b.path));
  }

  /**
   * @param {string} projectId
   * @param {string} path
   * @returns {Promise<VfsFile | null>}
   */
  async readFile(projectId, path) {
    const project = this.#ensureProject(projectId);
    const normalized = normalizePath(path);
    return project.get(normalized) ?? null;
  }

  /**
   * @param {string} projectId
   * @param {string} path
   * @param {string} content
   * @returns {Promise<VfsFile>}
   */
  async writeFile(projectId, path, content) {
    const project = this.#ensureProject(projectId);
    const normalized = normalizePath(path);
    const existing = project.get(normalized);
    const nextVersion = existing ? existing.version + 1 : 1;

    const record = {
      id: existing?.id ?? `mem_${fileId++}`,
      projectId,
      path: normalized,
      content,
      version: nextVersion
    };

    project.set(normalized, record);
    return record;
  }

  /**
   * @param {string} projectId
   * @param {string} path
   */
  async deleteFile(projectId, path) {
    const project = this.#ensureProject(projectId);
    project.delete(normalizePath(path));
  }

  /**
   * @param {string} projectId
   * @param {string} label
   */
  async snapshot(projectId, label = 'snapshot') {
    const files = await this.listFiles(projectId);
    return {
      id: `snapshot_${Date.now()}`,
      projectId,
      label,
      createdAt: new Date().toISOString(),
      files: files.map((file) => ({
        path: file.path,
        content: file.content,
        version: file.version
      }))
    };
  }
}
