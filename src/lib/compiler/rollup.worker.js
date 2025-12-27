import { dirname, joinPath, normalizePath, isBareImport } from '../vfs/path.js';
import { markdownToSvelte, loadMarked, loadMatter } from './markdown.js';

const ROLLUP_URL = 'https://esm.sh/rollup@3.29.4?bundle';
const SVELTE_VERSION = '4.2.20';
const SVELTE_COMPILER_URL = `https://esm.sh/svelte@${SVELTE_VERSION}/compiler`;
const DEFAULT_ROUTE = '/';
const DEFAULT_CDN = 'https://esm.sh';

const STATUE_CONTENT_MODULE = '__statue_content__.js';
const STATUE_KIT_MODULE = '__statue_kit__.js';
const STATUE_APP_STORES_MODULE = '__statue_app_stores__.js';
const STATUE_APP_MODULE = '__statue_app__.svelte';
const STATUE_ENTRY_MODULE = '__statue_entry__.js';

let rollupPromise;
let sveltePromise;

async function loadRollup() {
  if (!rollupPromise) {
    rollupPromise = import(/* @vite-ignore */ ROLLUP_URL).then((mod) => mod.rollup ?? mod);
  }
  return rollupPromise;
}

async function loadSvelteCompiler() {
  if (!sveltePromise) {
    sveltePromise = import(/* @vite-ignore */ SVELTE_COMPILER_URL).then((mod) => mod);
  }
  return sveltePromise;
}

function isHttp(id) {
  return id.startsWith('http://') || id.startsWith('https://');
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function removeFirstH1(html) {
  if (typeof html !== 'string') return '';
  return html.replace(/<h1[^>]*>(.*?)<\/h1>/, '');
}

function resolveWithExtensions(base, files) {
  const candidates = [
    base,
    `${base}.svelte`,
    `${base}.js`,
    `${base}.ts`,
    `${base}.md`,
    `${base}.svx`,
    `${base}.css`,
    `${base}.json`,
    `${base}/index.svelte`,
    `${base}/index.js`,
    `${base}/index.ts`,
    `${base}/index.md`,
    `${base}/index.css`
  ];

  for (const candidate of candidates) {
    if (files.has(candidate)) return candidate;
  }

  return null;
}

function resolveVirtualPath(importer, source, files) {
  if (source.startsWith('/')) {
    return resolveWithExtensions(normalizePath(source.slice(1)), files);
  }

  if (!importer) {
    return resolveWithExtensions(normalizePath(source), files);
  }

  const base = dirname(importer);
  const joined = joinPath(base, source);
  return resolveWithExtensions(joined, files);
}

function sanitizeCss(code) {
  return code
    .replace(/^\s*@source\s+[^;]+;?\s*$/gm, '')
    .replace(/@import\s+(?:url\()?['"]tailwindcss['"]\)?\s*;?/g, '')
    .replace(/@theme\s*{/g, ':root {');
}

async function inlineCssImports({ code, id, files, cdnBase, seen }) {
  const sanitized = sanitizeCss(code);
  const importRegex = /@import\s+(?:url\()?['"]([^'"]+)['"]\)?\s*;?/g;
  let result = '';
  let lastIndex = 0;
  let match;

  while ((match = importRegex.exec(sanitized))) {
    result += sanitized.slice(lastIndex, match.index);
    lastIndex = importRegex.lastIndex;

    const spec = match[1];
    if (!spec) continue;

    if (isHttp(spec)) {
      result += `@import "${spec}";`;
      continue;
    }

    if (isBareImport(spec)) {
      result += `@import "${cdnBase}/${spec}";`;
      continue;
    }

    const resolved = resolveVirtualPath(id, spec, files);
    if (!resolved || !files.has(resolved)) {
      result += match[0];
      continue;
    }

    if (seen.has(resolved)) {
      continue;
    }

    seen.add(resolved);
    const inlined = await inlineCssImports({
      code: files.get(resolved),
      id: resolved,
      files,
      cdnBase,
      seen
    });
    result += `\n/* inlined ${resolved} */\n${inlined}\n`;
  }

  result += sanitized.slice(lastIndex);
  return result;
}

function cssToJs(css) {
  return `const css = ${JSON.stringify(css)};\n` +
    `const style = document.createElement('style');\n` +
    `style.textContent = css;\n` +
    `document.head.appendChild(style);\n` +
    `export default css;\n`;
}

function createLinkTransformer(marked, currentDirectory) {
  const renderer = new marked.Renderer();
  const original = renderer.link.bind(renderer);

  renderer.link = (token) => {
    let href = token.href || '';
    const hasProtocol = href && /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(href);

    if (href && !hasProtocol && !href.startsWith('#')) {
      if (href.endsWith('.md')) {
        href = href.slice(0, -3);
      }

      if (href.startsWith('./') || href.startsWith('../')) {
        const resolved = normalizePath(joinPath(currentDirectory, href));
        href = `/${resolved}`.replace(/\/$/, '');
      } else if (!href.startsWith('/')) {
        const resolved = normalizePath(joinPath(currentDirectory, href));
        href = `/${resolved}`;
      }
    }

    return original({ ...token, href });
  };

  return renderer;
}

function formatTitle(slug) {
  return String(slug)
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function processTemplateVariables(content, siteConfig) {
  const safe = (value) => (value === undefined || value === null ? '' : String(value));
  const site = siteConfig.site ?? {};
  const contact = siteConfig.contact ?? {};
  const address = contact.address ?? {};
  const social = siteConfig.social ?? {};
  const legal = siteConfig.legal ?? {};
  const doNotSell = legal.doNotSell ?? {};

  const variables = {
    'site.name': safe(site.name),
    'site.description': safe(site.description),
    'site.url': safe(site.url),
    'site.author': safe(site.author),
    'contact.email': safe(contact.email),
    'contact.privacyEmail': safe(contact.privacyEmail),
    'contact.supportEmail': safe(contact.supportEmail),
    'contact.phone': safe(contact.phone),
    'contact.address.street': safe(address.street),
    'contact.address.city': safe(address.city),
    'contact.address.state': safe(address.state),
    'contact.address.zipCode': safe(address.zipCode),
    'contact.address.country': safe(address.country),
    'contact.address.full': safe(`${address.street || ''}, ${address.city || ''}, ${address.state || ''} ${address.zipCode || ''}`.trim()),
    'social.twitter': safe(social.twitter),
    'social.github': safe(social.github),
    'social.linkedin': safe(social.linkedin),
    'social.facebook': safe(social.facebook),
    'social.instagram': safe(social.instagram),
    'social.youtube': safe(social.youtube),
    'social.discord': safe(social.discord),
    'social.reddit': safe(social.reddit),
    'legal.privacyPolicyLastUpdated': safe(legal.privacyPolicyLastUpdated),
    'legal.termsLastUpdated': safe(legal.termsLastUpdated),
    'legal.doNotSell.processingTime': safe(doNotSell.processingTime),
    'date.now': new Date().toLocaleDateString('en-US'),
    'date.year': String(new Date().getFullYear()),
    'date.month': new Date().toLocaleDateString('en-US', { month: 'long' }),
    'date.day': String(new Date().getDate())
  };

  return String(content ?? '').replace(/\{\{([^}]+)\}\}/g, (match, variableName) => {
    const key = variableName.trim();
    if (Object.hasOwn(variables, key)) {
      return variables[key];
    }
    return match;
  });
}

async function parseSiteConfig(code) {
  if (!code) return {};
  try {
    const cleaned = code
      .replace(/export\s+default\s+/g, 'return ')
      .replace(/export\s+const\s+siteConfig\s*=/g, 'const siteConfig =');
    const fn = new Function(`${cleaned}`);
    const result = fn();
    return result && typeof result === 'object' ? result : {};
  } catch {
    return {};
  }
}

async function buildContentEntries(files, siteConfig) {
  const matter = await loadMatter();
  const marked = await loadMarked();

  const entries = [];
  const markdownFiles = Array.from(files.keys())
    .filter((path) => path.startsWith('content/') && path.endsWith('.md'))
    .sort();

  for (const filePath of markdownFiles) {
    const raw = files.get(filePath) ?? '';
    const relativePath = normalizePath(filePath.slice('content/'.length));
    const rawDirectory = dirname(relativePath);
    const directory = rawDirectory || 'root';
    const slug = relativePath.split('/').pop()?.replace(/\.md$/, '') ?? '';
    const url = rawDirectory ? `/${rawDirectory}/${slug}` : `/${slug}`;

    const { data, content } = matter(raw);
    const processedContent = processTemplateVariables(content, siteConfig);
    const processedMetadata = {};

    for (const [key, value] of Object.entries(data ?? {})) {
      processedMetadata[key] = typeof value === 'string'
        ? processTemplateVariables(value, siteConfig)
        : value;
    }

    const metadata = {
      title: processedMetadata.title || formatTitle(slug),
      description: processedMetadata.description || '',
      date: processedMetadata.date || null,
      author: processedMetadata.author || null,
      ...processedMetadata
    };

    const renderer = createLinkTransformer(marked, rawDirectory);
    const html = marked.parse(processTemplateVariables(processedContent, siteConfig), { renderer });
    const trimmed = removeFirstH1(typeof html === 'string' ? html : '');

    const mainDirectory = directory.split('/')[0] || 'root';

    entries.push({
      slug,
      path: relativePath,
      url,
      directory,
      mainDirectory,
      depth: rawDirectory ? rawDirectory.split('/').length : 0,
      content: trimmed,
      metadata
    });
  }

  return entries;
}

function createContentModule(contentEntries, siteConfig) {
  const payload = JSON.stringify(contentEntries);
  const configPayload = JSON.stringify(siteConfig ?? {});

  return `const contentEntries = ${payload};\n` +
    `const siteConfig = ${configPayload};\n` +
    `export const formatTitle = (slug) => String(slug).split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' ');\n` +
    `const normalizeUrl = (url) => (url.endsWith('/') && url.length > 1 ? url.slice(0, -1) : url);\n` +
    `const safe = (value) => (value === undefined || value === null ? '' : String(value));\n` +
    `export const processTemplateVariables = (content) => {\n` +
    `  const site = siteConfig.site || {};\n` +
    `  const contact = siteConfig.contact || {};\n` +
    `  const address = contact.address || {};\n` +
    `  const social = siteConfig.social || {};\n` +
    `  const legal = siteConfig.legal || {};\n` +
    `  const doNotSell = legal.doNotSell || {};\n` +
    `  const variables = {\n` +
    `    'site.name': safe(site.name),\n` +
    `    'site.description': safe(site.description),\n` +
    `    'site.url': safe(site.url),\n` +
    `    'site.author': safe(site.author),\n` +
    `    'contact.email': safe(contact.email),\n` +
    `    'contact.privacyEmail': safe(contact.privacyEmail),\n` +
    `    'contact.supportEmail': safe(contact.supportEmail),\n` +
    `    'contact.phone': safe(contact.phone),\n` +
    `    'contact.address.street': safe(address.street),\n` +
    `    'contact.address.city': safe(address.city),\n` +
    `    'contact.address.state': safe(address.state),\n` +
    `    'contact.address.zipCode': safe(address.zipCode),\n` +
    `    'contact.address.country': safe(address.country),\n` +
    `    'contact.address.full': safe((address.street || '') + ', ' + (address.city || '') + ', ' + (address.state || '') + ' ' + (address.zipCode || '')),\n` +
    `    'social.twitter': safe(social.twitter),\n` +
    `    'social.github': safe(social.github),\n` +
    `    'social.linkedin': safe(social.linkedin),\n` +
    `    'social.facebook': safe(social.facebook),\n` +
    `    'social.instagram': safe(social.instagram),\n` +
    `    'social.youtube': safe(social.youtube),\n` +
    `    'social.discord': safe(social.discord),\n` +
    `    'social.reddit': safe(social.reddit),\n` +
    `    'legal.privacyPolicyLastUpdated': safe(legal.privacyPolicyLastUpdated),\n` +
    `    'legal.termsLastUpdated': safe(legal.termsLastUpdated),\n` +
    `    'legal.doNotSell.processingTime': safe(doNotSell.processingTime),\n` +
    `    'date.now': new Date().toLocaleDateString('en-US'),\n` +
    `    'date.year': String(new Date().getFullYear()),\n` +
    `    'date.month': new Date().toLocaleDateString('en-US', { month: 'long' }),\n` +
    `    'date.day': String(new Date().getDate())\n` +
    `  };\n` +
    `  return String(content ?? '').replace(/\\{\\{([^}]+)\\}\\}/g, (match, variableName) => {\n` +
    `    const key = variableName.trim();\n` +
    `    if (Object.hasOwn(variables, key)) {\n` +
    `      return variables[key];\n` +
    `    }\n` +
    `    return match;\n` +
    `  });\n` +
    `};\n` +
    `export const scanContentDirectory = () => contentEntries;\n` +
    `export const getAllContent = () => contentEntries;\n` +
    `export const clearContentCache = () => {};\n` +
    `export const truncateContent = (content, maxLength = 200) => content.length <= maxLength ? content : content.slice(0, maxLength) + '...';\n` +
    `export const getContentByUrl = (url) => {\n` +
    `  const normalized = normalizeUrl(url);\n` +
    `  return contentEntries.find(entry => normalizeUrl(entry.url) === normalized);\n` +
    `};\n` +
    `export const getContentByDirectory = (directory) => {\n` +
    `  if (directory === 'root') return contentEntries.filter(entry => entry.directory === 'root');\n` +
    `  return contentEntries.filter(entry => entry.directory === directory || entry.directory.startsWith(directory + '/'));\n` +
    `};\n` +
    `export const getContentDirectories = () => {\n` +
    `  const dirs = new Set();\n` +
    `  contentEntries.forEach(entry => {\n` +
    `    if (entry.directory && entry.directory !== 'root') {\n` +
    `      dirs.add(entry.directory.split('/')[0]);\n` +
    `    }\n` +
    `  });\n` +
    `  return Array.from(dirs).map(name => ({\n` +
    `    name,\n` +
    `    path: 'content/' + name,\n` +
    `    title: formatTitle(name),\n` +
    `    url: '/' + name\n` +
    `  }));\n` +
    `};\n` +
    `export const getSubDirectories = (directory) => {\n` +
    `  const subdirs = new Set();\n` +
    `  const contents = contentEntries.filter(entry => entry.directory !== 'root' && (entry.directory === directory || entry.directory.startsWith(directory + '/')));\n` +
    `  contents.forEach(entry => {\n` +
    `    const relativePath = entry.directory.replace(directory + '/', '');\n` +
    `    if (relativePath && relativePath.includes('/')) {\n` +
    `      const firstLevel = relativePath.split('/')[0];\n` +
    `      subdirs.add(firstLevel);\n` +
    `    }\n` +
    `  });\n` +
    `  return Array.from(subdirs).map(subdir => ({\n` +
    `    name: subdir,\n` +
    `    path: directory + '/' + subdir,\n` +
    `    title: formatTitle(subdir),\n` +
    `    url: '/' + directory + '/' + subdir\n` +
    `  }));\n` +
    `};\n` +
    `export const getSidebarTree = (directory) => {\n` +
    `  const groups = {};\n` +
    `  const directoryContent = contentEntries.filter(entry => entry.directory === directory || entry.directory.startsWith(directory + '/'));\n` +
    `  directoryContent.forEach(entry => {\n` +
    `    const relativePath = entry.directory === directory ? '' : entry.directory.replace(directory + '/', '');\n` +
    `    const parts = relativePath.split('/').filter(Boolean);\n` +
    `    const groupKey = parts[0] || '_root';\n` +
    `    if (!groups[groupKey]) {\n` +
    `      groups[groupKey] = { title: groupKey === '_root' ? formatTitle(directory) : formatTitle(groupKey), items: [] };\n` +
    `    }\n` +
    `    groups[groupKey].items.push({ title: entry.metadata.title, url: entry.url, order: entry.metadata.order || 999 });\n` +
    `  });\n` +
    `  Object.values(groups).forEach(group => group.items.sort((a, b) => a.order - b.order));\n` +
    `  const result = [];\n` +
    `  if (groups._root) {\n` +
    `    groups._root.items.forEach(item => result.push(item));\n` +
    `    delete groups._root;\n` +
    `  }\n` +
    `  Object.entries(groups).forEach(([key, group]) => {\n` +
    `    result.push({ title: group.title, children: group.items });\n` +
    `  });\n` +
    `  return result;\n` +
    `};\n` +
    `export const getAllDirectoriesSidebar = () => {\n` +
    `  return getContentDirectories().map(dir => ({ title: dir.title, url: dir.url, children: getSidebarTree(dir.name) }));\n` +
    `};\n`;
}

function createKitModule() {
  return `export function error(status, message) {\n` +
    `  const err = new Error(message || 'Error');\n` +
    `  err.status = status;\n` +
    `  return err;\n` +
    `}\n` +
    `export function redirect(status, location) {\n` +
    `  const err = new Error('Redirect');\n` +
    `  err.status = status;\n` +
    `  err.location = location;\n` +
    `  return err;\n` +
    `}\n`;
}

function createAppStoresModule(params, routeId, routePath) {
  const paramsPayload = JSON.stringify(params ?? {});
  const routeIdPayload = JSON.stringify(routeId ?? null);
  const routePathPayload = JSON.stringify(routePath ?? '/');
  return `import { readable } from 'svelte/store';\n` +
    `const routeParams = ${paramsPayload};\n` +
    `const routeId = ${routeIdPayload};\n` +
    `const routeUrl = new URL(${routePathPayload}, 'https://preview.local');\n` +
    `const getPage = () => ({\n` +
    `  url: routeUrl,\n` +
    `  params: routeParams,\n` +
    `  route: { id: routeId }\n` +
    `});\n` +
    `export const page = readable(getPage(), (set) => {\n` +
    `  const handler = () => set(getPage());\n` +
    `  window.addEventListener('popstate', handler);\n` +
    `  return () => window.removeEventListener('popstate', handler);\n` +
    `});\n`;
}

function buildRouteManifest(files) {
  const routes = [];
  for (const path of files.keys()) {
    if (!path.startsWith('src/routes/') || !path.endsWith('/+page.svelte')) continue;
    const relative = path.slice('src/routes/'.length, -'/+page.svelte'.length);
    const segments = relative ? relative.split('/') : [];
    const { regex, paramNames, score } = routePattern(segments);
    routes.push({
      path,
      segments,
      regex,
      paramNames,
      score
    });
  }

  routes.sort((a, b) => b.score - a.score);
  return routes;
}

function routePattern(segments) {
  const paramNames = [];
  let score = 0;
  const pattern = segments.map((segment) => {
    if (segment.startsWith('[...') && segment.endsWith(']')) {
      const name = segment.slice(4, -1);
      paramNames.push(name);
      score += 1;
      return '(.+)';
    }

    if (segment.startsWith('[') && segment.endsWith(']')) {
      const name = segment.slice(1, -1);
      paramNames.push(name);
      score += 2;
      return '([^/]+)';
    }

    score += 3;
    return escapeRegExp(segment);
  }).join('/');

  const regex = pattern ? new RegExp(`^/${pattern}/?$`) : /^\/$/;
  return { regex, paramNames, score };
}

function matchRoute(routePath, routes) {
  const normalized = routePath === '/' ? '/' : routePath.replace(/\/$/, '');
  for (const route of routes) {
    const match = route.regex.exec(normalized);
    if (!match) continue;

    const params = {};
    route.paramNames.forEach((name, index) => {
      params[name] = match[index + 1];
    });

    return { route, params };
  }
  return null;
}

function routeIdFromSegments(segments) {
  if (!segments.length) return '/';
  return `/${segments.join('/')}`;
}

function collectLayoutModules(pagePath, files) {
  const layouts = [];
  const routesRoot = 'src/routes';
  const pageDir = dirname(pagePath);

  if (!pageDir.startsWith(routesRoot)) return layouts;

  const relativeDir = pageDir.slice(routesRoot.length + 1);
  const segments = relativeDir ? relativeDir.split('/') : [];
  let current = routesRoot;

  const addLayout = () => {
    const layoutPath = `${current}/+layout.svelte`;
    const loadPath = `${current}/+layout.js`;
    const serverPath = `${current}/+layout.server.js`;
    layouts.push({
      dir: current,
      layoutPath: files.has(layoutPath) ? layoutPath : null,
      loadPath: files.has(loadPath) ? loadPath : null,
      serverPath: files.has(serverPath) ? serverPath : null
    });
  };

  addLayout();
  for (const segment of segments) {
    current = `${current}/${segment}`;
    addLayout();
  }

  return layouts;
}

function collectPageModules(pagePath, files) {
  const pageDir = dirname(pagePath);
  const loadPath = `${pageDir}/+page.js`;
  const serverPath = `${pageDir}/+page.server.js`;
  return {
    pagePath,
    loadPath: files.has(loadPath) ? loadPath : null,
    serverPath: files.has(serverPath) ? serverPath : null
  };
}

function collectLoadModules(layouts, pageModule) {
  const loads = [];
  layouts.forEach((layout, index) => {
    if (layout.serverPath) {
      loads.push({ name: `layoutServer${index}`, path: layout.serverPath });
    }
    if (layout.loadPath) {
      loads.push({ name: `layout${index}`, path: layout.loadPath });
    }
  });
  if (pageModule.serverPath) {
    loads.push({ name: 'pageServer', path: pageModule.serverPath });
  }
  if (pageModule.loadPath) {
    loads.push({ name: 'page', path: pageModule.loadPath });
  }
  return loads;
}

function createVfsPlugin({ files, cdnBase, cssCollector, warnings }) {
  return {
    name: 'vfs',
    resolveId(source, importer) {
      if (source.startsWith('\0')) return null;
      if (isHttp(source)) return source;

      if (source === 'statue-ssg/cms/content-processor' || source === 'statue-ssg/cms/content-processor.js') {
        return STATUE_CONTENT_MODULE;
      }
      if (source === '@sveltejs/kit') return STATUE_KIT_MODULE;
      if (source === '$app/stores') return STATUE_APP_STORES_MODULE;

      if (source.startsWith('$lib/')) {
        const aliased = `src/lib/${source.slice('$lib/'.length)}`;
        const resolved = resolveVirtualPath(null, aliased, files);
        if (resolved) return resolved;
      }

      if (importer && isHttp(importer) && (source.startsWith('.') || source.startsWith('/'))) {
        return new URL(source, importer).toString();
      }

      if (source === 'svelte' || source.startsWith('svelte/')) {
        const suffix = source === 'svelte' ? '' : `/${source.slice('svelte/'.length)}`;
        return `${cdnBase}/svelte@${SVELTE_VERSION}${suffix}`;
      }

      if (files.has(source)) {
        return source;
      }

      if (isBareImport(source)) {
        return `${cdnBase}/${source}`;
      }

      const resolved = resolveVirtualPath(importer, source, files);
      if (resolved) return resolved;

      if (importer) {
        warnings.push({
          code: 'VFS_MISSING',
          message: `Missing file ${source} imported from ${importer}`
        });
      }

      return null;
    },
    async load(id) {
      if (isHttp(id)) {
        const response = await fetch(id);
        if (!response.ok) {
          throw new Error(`Failed to fetch ${id}: ${response.status}`);
        }
        return response.text();
      }

      if (files.has(id)) {
        return files.get(id);
      }

      return null;
    },
    async transform(code, id) {
      if (id.endsWith('.svelte')) {
        const compiler = await loadSvelteCompiler();
        const compiled = compiler.compile(code, {
          filename: id,
          generate: 'dom',
          css: 'injected'
        });

        if (compiled.css?.code) {
          cssCollector.push(compiled.css.code);
        }

        return {
          code: compiled.js.code,
          map: compiled.js.map
        };
      }

      if (id.endsWith('.md') || id.endsWith('.svx')) {
        const svelteSource = await markdownToSvelte(code, id);
        const compiler = await loadSvelteCompiler();
        const compiled = compiler.compile(svelteSource, {
          filename: id,
          generate: 'dom',
          css: 'injected'
        });

        if (compiled.css?.code) {
          cssCollector.push(compiled.css.code);
        }

        return {
          code: compiled.js.code,
          map: compiled.js.map
        };
      }

      if (id.endsWith('.css')) {
        const inlined = await inlineCssImports({
          code,
          id,
          files,
          cdnBase,
          seen: new Set([id])
        });
        return {
          code: cssToJs(inlined),
          map: null
        };
      }

      return null;
    }
  };
}

async function compileProject(message) {
  const cdnBase = message.cdnBase ?? DEFAULT_CDN;
  const routePath = message.routePath ?? DEFAULT_ROUTE;
  const warnings = [];

  const files = new Map();
  for (const file of message.files ?? []) {
    files.set(normalizePath(file.path), file.content);
  }

  const siteConfig = await parseSiteConfig(files.get('site.config.js') ?? '');
  const contentEntries = await buildContentEntries(files, siteConfig);
  files.set(STATUE_CONTENT_MODULE, createContentModule(contentEntries, siteConfig));
  files.set(STATUE_KIT_MODULE, createKitModule());

  const routes = buildRouteManifest(files);
  const match = matchRoute(routePath, routes);
  if (!match) {
    throw new Error(`No route matches ${routePath}`);
  }

  const pagePath = match.route.path;
  const layoutModules = collectLayoutModules(pagePath, files);
  const pageModule = collectPageModules(pagePath, files);
  const loadModules = collectLoadModules(layoutModules, pageModule);
  const routeId = routeIdFromSegments(match.route.segments);

  files.set(STATUE_APP_STORES_MODULE, createAppStoresModule(match.params, routeId, routePath));

  const layoutComponents = layoutModules.filter((layout) => layout.layoutPath);
  const layoutImports = layoutComponents
    .map((layout, index) => `import Layout${index} from '/${layout.layoutPath}';\n`)
    .join('');
  const layoutOpen = layoutComponents
    .map((_, index) => `<Layout${index} {data}>\n`)
    .join('');
  const layoutClose = layoutComponents
    .map((_, index) => `</Layout${layoutComponents.length - 1 - index}>\n`)
    .join('');

  const appSource = `<script>\n` +
    `${layoutImports}` +
    `import Page from '/${pagePath}';\n` +
    `export let data = {};\n` +
    `</script>\n\n` +
    `${layoutOpen}` +
    `<Page {data} />\n` +
    `${layoutClose}`;

  files.set(STATUE_APP_MODULE, appSource);

  const loadImports = loadModules
    .map((mod) => `import { load as ${mod.name} } from '/${mod.path}';\n`)
    .join('');
  const loadSteps = loadModules.map((mod) => mod.name).join(', ');

  const entrySource = `${loadImports}` +
    `import App from '/${STATUE_APP_MODULE}';\n` +
    `const routeId = ${JSON.stringify(routeId)};\n` +
    `const params = ${JSON.stringify(match.params)};\n` +
    `const url = new URL(${JSON.stringify(routePath)}, 'https://preview.local');\n` +
    `let data = {};\n` +
    `const parent = () => data;\n` +
    `const noop = () => {};\n` +
    `const runLoad = async (fn) => {\n` +
    `  if (typeof fn !== 'function') return;\n` +
    `  const result = await fn({ params, url, parent, fetch, depends: noop, setHeaders: noop, route: { id: routeId } });\n` +
    `  if (result && typeof result === 'object') {\n` +
    `    data = { ...data, ...result };\n` +
    `  }\n` +
    `};\n` +
    `let loadError = null;\n` +
    `const loadSteps = [${loadSteps}];\n` +
    `for (const step of loadSteps) {\n` +
    `  if (!step || loadError) continue;\n` +
    `  try {\n` +
    `    await runLoad(step);\n` +
    `  } catch (err) {\n` +
    `    loadError = err;\n` +
    `  }\n` +
    `}\n` +
    `if (loadError) {\n` +
    `  console.error('Load failed', loadError);\n` +
    `  data = {\n` +
    `    ...data,\n` +
    `    error: {\n` +
    `      message: loadError?.message || 'Load failed',\n` +
    `      status: loadError?.status,\n` +
    `      location: loadError?.location\n` +
    `    }\n` +
    `  };\n` +
    `}\n` +
    `const target = document.getElementById('app');\n` +
    `const app = target ? new App({ target, props: { data } }) : null;\n` +
    `export default app;\n`;

  files.set(STATUE_ENTRY_MODULE, entrySource);

  const cssCollector = [];
  const rollup = await loadRollup();

  const bundle = await rollup({
    input: STATUE_ENTRY_MODULE,
    plugins: [createVfsPlugin({ files, cdnBase, cssCollector, warnings })],
    onwarn(warning, warn) {
      warnings.push({
        code: warning.code,
        message: warning.message
      });
      warn(warning);
    }
  });

  const { output } = await bundle.generate({
    format: 'esm',
    sourcemap: 'inline'
  });

  const chunk = output.find((item) => item.type === 'chunk');
  if (!chunk) {
    throw new Error('Rollup produced no JS chunks');
  }

  return {
    code: chunk.code,
    css: cssCollector.join('\n'),
    warnings
  };
}

self.onmessage = async (event) => {
  const { id, type } = event.data ?? {};
  if (type !== 'compile') return;

  try {
    const result = await compileProject(event.data);
    self.postMessage({
      id,
      ok: true,
      result
    });
  } catch (error) {
    self.postMessage({
      id,
      ok: false,
      error: error?.message ?? 'Compilation failed'
    });
  }
};
