import { normalizePath } from './path.js';

/**
 * @typedef {Object} PocketBaseConfig
 * @property {string} baseUrl
 * @property {string} [authToken]
 */

/**
 * @typedef {Object} VfsFile
 * @property {string} id
 * @property {string} projectId
 * @property {string} path
 * @property {string} content
 * @property {number} version
 */

const DEFAULT_PER_PAGE = 200;

export class PocketBaseVfs {
  /** @type {PocketBaseConfig} */
  #config;

  constructor(config) {
    if (!config?.baseUrl) {
      throw new Error('PocketBaseVfs requires baseUrl');
    }
    this.#config = config;
  }

  #headers() {
    const headers = {
      'Content-Type': 'application/json'
    };
    if (this.#config.authToken) {
      headers.Authorization = `Bearer ${this.#config.authToken}`;
    }
    return headers;
  }

  async #request(path, options = {}) {
    const url = `${this.#config.baseUrl}${path}`;
    const response = await fetch(url, {
      ...options,
      headers: {
        ...this.#headers(),
        ...options.headers
      }
    });

    if (!response.ok) {
      const text = await response.text();
      throw new Error(`PocketBase request failed (${response.status}): ${text}`);
    }

    if (response.status === 204) return null;
    return response.json();
  }

  async #fetchAll(path, params = {}) {
    let page = 1;
    const perPage = params.perPage ?? DEFAULT_PER_PAGE;
    const items = [];

    while (true) {
      const query = new URLSearchParams({
        ...params,
        page: String(page),
        perPage: String(perPage)
      });
      const data = await this.#request(`${path}?${query.toString()}`, { method: 'GET' });
      items.push(...data.items);
      if (page >= data.totalPages) break;
      page += 1;
    }

    return items;
  }

  /**
   * @param {string} projectId
   * @returns {Promise<VfsFile[]>}
   */
  async listFiles(projectId) {
    const filter = `project_id="${projectId}"`;
    const items = await this.#fetchAll('/api/collections/files/records', {
      filter
    });

    return items.map((item) => ({
      id: item.id,
      projectId: item.project_id,
      path: item.path,
      content: item.content,
      version: item.version
    }));
  }

  /**
   * @param {string} projectId
   * @param {string} path
   * @returns {Promise<VfsFile | null>}
   */
  async readFile(projectId, path) {
    const normalized = normalizePath(path);
    const filter = `project_id="${projectId}" && path="${normalized}"`;
    const items = await this.#fetchAll('/api/collections/files/records', {
      filter,
      perPage: 1
    });

    if (!items.length) return null;
    const item = items[0];
    return {
      id: item.id,
      projectId: item.project_id,
      path: item.path,
      content: item.content,
      version: item.version
    };
  }

  /**
   * @param {string} projectId
   * @param {string} path
   * @param {string} content
   * @returns {Promise<VfsFile>}
   */
  async writeFile(projectId, path, content) {
    const normalized = normalizePath(path);
    const existing = await this.readFile(projectId, normalized);
    const version = existing ? existing.version + 1 : 1;

    if (existing) {
      const updated = await this.#request(`/api/collections/files/records/${existing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          content,
          version
        })
      });

      return {
        id: updated.id,
        projectId: updated.project_id,
        path: updated.path,
        content: updated.content,
        version: updated.version
      };
    }

    const created = await this.#request('/api/collections/files/records', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        path: normalized,
        content,
        version
      })
    });

    return {
      id: created.id,
      projectId: created.project_id,
      path: created.path,
      content: created.content,
      version: created.version
    };
  }

  /**
   * @param {string} projectId
   * @param {string} path
   */
  async deleteFile(projectId, path) {
    const existing = await this.readFile(projectId, path);
    if (!existing) return;
    await this.#request(`/api/collections/files/records/${existing.id}`, {
      method: 'DELETE'
    });
  }

  /**
   * @param {string} projectId
   * @param {string} label
   */
  async snapshot(projectId, label = 'snapshot') {
    const files = await this.listFiles(projectId);
    const snapshot = await this.#request('/api/collections/history/records', {
      method: 'POST',
      body: JSON.stringify({
        project_id: projectId,
        label,
        files: JSON.stringify(files)
      })
    });

    return snapshot;
  }
}
