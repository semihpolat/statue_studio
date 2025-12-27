const DEFAULT_ROUTE = '/';

/**
 * @typedef {Object} CompilerOptions
 * @property {{ listFiles: (projectId: string) => Promise<Array<{ path: string, content: string }>> }} vfs
 * @property {string} projectId
 * @property {string} [routePath]
 * @property {string} [cdnBase]
 */

export function createCompiler(options) {
  if (!options?.vfs || !options?.projectId) {
    throw new Error('createCompiler requires vfs and projectId');
  }

  const worker = new Worker(new URL('./rollup.worker.js', import.meta.url), {
    type: 'module'
  });

  let seq = 0;
  const pending = new Map();

  worker.onmessage = (event) => {
    const { id, ok, result, error } = event.data ?? {};
    if (!pending.has(id)) return;
    const { resolve, reject } = pending.get(id);
    pending.delete(id);

    if (ok) {
      resolve(result);
    } else {
      reject(new Error(error));
    }
  };

  async function compile({ routePath } = {}) {
    const files = await options.vfs.listFiles(options.projectId);
    const payload = {
      type: 'compile',
      id: `compile_${seq++}`,
      routePath: routePath ?? options.routePath ?? DEFAULT_ROUTE,
      cdnBase: options.cdnBase,
      files
    };

    worker.postMessage(payload);

    return new Promise((resolve, reject) => {
      pending.set(payload.id, { resolve, reject });
    });
  }

  function dispose() {
    worker.terminate();
  }

  return {
    compile,
    dispose
  };
}

export function createPreviewHtml({ code, css }) {
  return `<!doctype html>\n` +
    `<html lang=\"en\">\n` +
    `<head>\n` +
    `  <meta charset=\"utf-8\" />\n` +
    `  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n` +
    `  <script>\n` +
    `    window.tailwind = { config: {} };\n` +
    `  </script>\n` +
    `  <script src=\"https://cdn.tailwindcss.com?plugins=typography\"></script>\n` +
    `  <style>${css ?? ''}</style>\n` +
    `  <style>body{margin:0;font-family:system-ui}</style>\n` +
    `</head>\n` +
    `<body>\n` +
    `  <div id=\"app\"></div>\n` +
    `  <script>\n` +
    `    const overlay = document.createElement('pre');\n` +
    `    overlay.id = '__statue_error__';\n` +
    `    overlay.style.cssText = 'position:fixed;inset:12px;z-index:9999;background:#1b1b1b;color:#ffd479;padding:12px;border-radius:8px;overflow:auto;white-space:pre-wrap;font-size:12px;display:none;';\n` +
    `    document.body.appendChild(overlay);\n` +
    `    const showError = (error) => {\n` +
    `      if (!error) return;\n` +
    `      const message = typeof error === 'string' ? error : (error.stack || error.message || JSON.stringify(error));\n` +
    `      overlay.textContent = message;\n` +
    `      overlay.style.display = 'block';\n` +
    `    };\n` +
    `    window.addEventListener('error', (event) => showError(event.error || event.message));\n` +
    `    window.addEventListener('unhandledrejection', (event) => showError(event.reason));\n` +
    `  </script>\n` +
    `  <script type=\"module\">\n${code}\n</script>\n` +
    `</body>\n` +
    `</html>`;
}
