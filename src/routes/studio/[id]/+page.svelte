<script>
  import { onMount, onDestroy } from 'svelte';
  import { createCompiler, createPreviewHtml } from '$lib/compiler/index.js';
  import { createVfs } from '$lib/vfs/index.js';
  import { seedTemplate } from '$lib/statue/templates.js';
  import { buildRouteCandidates } from '$lib/statue/routes.js';

  export let data;

  let iframeEl;
  let status = 'idle';
  let error = '';
  let warnings = [];
  let routePath = '/blog';
  let routeOptions = [];

  let compiler;
  let vfs;
  let projectId = 'local-demo';
  let compileToken = 0;
  let currentPreviewUrl = '';
  let detachLinkInterceptor = null;

  function attachLinkInterceptor() {
    if (!iframeEl?.contentDocument) return;
    if (detachLinkInterceptor) detachLinkInterceptor();

    const handler = (event) => {
      const anchor = event.target?.closest?.('a');
      if (!anchor) return;
      if (anchor.target && anchor.target !== '_self') return;
      const href = anchor.getAttribute('href');
      if (!href || href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) {
        return;
      }
      if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('//')) {
        return;
      }

      event.preventDefault();
      let nextRoute = href;
      try {
        const resolved = new URL(href, new URL(routePath, 'https://preview.local'));
        nextRoute = resolved.pathname + resolved.search + resolved.hash;
      } catch {
        nextRoute = href.startsWith('/') ? href : `/${href}`;
      }
      if (nextRoute === routePath) return;
      routePath = nextRoute;
      compileAndRender(nextRoute);
    };

    iframeEl.contentDocument.addEventListener('click', handler);
    detachLinkInterceptor = () => iframeEl?.contentDocument?.removeEventListener('click', handler);
  }

  async function compileAndRender(nextRoute = routePath) {
    if (!compiler) return;
    const runId = ++compileToken;
    status = 'loading';
    error = '';
    warnings = [];
    routePath = nextRoute;
    if (!routeOptions.includes(routePath)) {
      routeOptions = [...routeOptions, routePath].sort((a, b) => a.localeCompare(b));
    }

    try {
      const result = await compiler.compile({ routePath: nextRoute });
      if (runId !== compileToken) return;
      warnings = result.warnings ?? [];

      const html = createPreviewHtml(result);
      const blob = new Blob([html], { type: 'text/html' });
      const url = URL.createObjectURL(blob);
      if (currentPreviewUrl) URL.revokeObjectURL(currentPreviewUrl);
      currentPreviewUrl = url;
      if (iframeEl) iframeEl.src = url;
      status = 'ready';
    } catch (err) {
      if (runId !== compileToken) return;
      error = err?.message ?? 'Compilation failed';
      status = 'error';
    }
  }

  onMount(async () => {
    status = 'loading';
    error = '';

    projectId = data?.projectId ?? 'local-demo';
    vfs = createVfs({ mode: 'memory' });
    await seedTemplate({ vfs, projectId, templateId: 'blog' });

    compiler = createCompiler({
      vfs,
      projectId
    });

    try {
      const files = await vfs.listFiles(projectId);
      routeOptions = buildRouteCandidates(files);
      if (!routeOptions.includes(routePath) && routeOptions.length > 0) {
        routePath = routeOptions[0];
      }
      await compileAndRender(routePath);
    } catch (err) {
      error = err?.message ?? 'Compilation failed';
      status = 'error';
    }
  });

  onDestroy(() => {
    if (compiler) compiler.dispose();
    if (detachLinkInterceptor) detachLinkInterceptor();
    if (currentPreviewUrl) URL.revokeObjectURL(currentPreviewUrl);
  });
</script>

<svelte:head>
  <title>Statue Studio</title>
</svelte:head>

<div class="studio-shell">
  <aside class="sidebar">
    <div class="panel">
      <h2>Routes</h2>
      <form
        class="route-form"
        on:submit|preventDefault={() => compileAndRender(routePath)}
      >
        <input
          class="route-input"
          bind:value={routePath}
          list="route-options"
          placeholder="/blog"
        />
        <button class="route-button" type="submit">Go</button>
      </form>
      <datalist id="route-options">
        {#each routeOptions as option}
          <option value={option}></option>
        {/each}
      </datalist>
      <p class="route-hint">Click links in preview to navigate.</p>
    </div>
    <div class="panel">Sidebar (VFS tree + templates)</div>
  </aside>
  <section class="editor">Editor (Monaco/CodeMirror)</section>
  <section class="preview">
    {#if status === 'error'}
      <div class="error">{error}</div>
    {:else}
      <iframe bind:this={iframeEl} on:load={attachLinkInterceptor} title="Preview"></iframe>
    {/if}
    {#if warnings.length}
      <div class="warnings">
        <h3>Warnings</h3>
        <ul>
          {#each warnings as warning}
            <li>{warning.message}</li>
          {/each}
        </ul>
      </div>
    {/if}
  </section>
  <div class="ai-chat">AI Chat</div>
</div>

<style>
  .studio-shell {
    display: grid;
    grid-template-columns: 240px 1fr 1fr;
    grid-template-rows: 1fr;
    height: 100vh;
    gap: 12px;
    padding: 12px;
    box-sizing: border-box;
  }
  .sidebar,
  .editor,
  .preview,
  .ai-chat {
    border: 1px solid #ddd;
    border-radius: 8px;
    padding: 12px;
  }
  .preview iframe {
    width: 100%;
    height: 100%;
    border: none;
    background: #fff;
  }
  .panel {
    display: grid;
    gap: 8px;
  }
  .route-form {
    display: flex;
    gap: 8px;
  }
  .route-input {
    flex: 1;
    padding: 6px 8px;
  }
  .route-button {
    padding: 6px 10px;
  }
  .route-hint {
    font-size: 12px;
    color: #666;
    margin: 0;
  }
  .warnings {
    margin-top: 12px;
    font-size: 12px;
    color: #9a6a00;
  }
  .ai-chat {
    position: fixed;
    right: 16px;
    bottom: 16px;
    width: 280px;
    height: 320px;
    background: #fff;
  }
</style>
