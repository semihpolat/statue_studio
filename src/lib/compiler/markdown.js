const MARKED_URL = 'https://esm.sh/marked@15.0.7?bundle';
const MATTER_URL = 'https://esm.sh/gray-matter@4.0.3?bundle';

let markedPromise;
let matterPromise;

export async function loadMarked() {
  if (!markedPromise) {
    markedPromise = import(/* @vite-ignore */ MARKED_URL).then((mod) => mod.marked ?? mod);
  }
  return markedPromise;
}

export async function loadMatter() {
  if (!matterPromise) {
    matterPromise = import(/* @vite-ignore */ MATTER_URL).then((mod) => mod.default ?? mod);
  }
  return matterPromise;
}

function titleFromHeading(markdown) {
  const match = markdown.match(/^#\s+(.+)$/m);
  return match ? match[1].trim() : null;
}

/**
 * @param {string} markdown
 * @param {string} filename
 */
export async function markdownToSvelte(markdown, filename) {
  const matter = await loadMatter();
  const { content, data } = matter(markdown);
  const title = data?.title ?? titleFromHeading(content) ?? filename;

  const marked = await loadMarked();
  const html = marked.parse(content);

  return `<!-- Generated from ${filename} -->\n` +
    `<script>\n` +
    `  export const metadata = ${JSON.stringify(data ?? {})};\n` +
    `</script>\n\n` +
    `<svelte:head>\n` +
    `  <title>${title}</title>\n` +
    `</svelte:head>\n\n` +
    `<article class=\"statue-markdown\">{@html ${JSON.stringify(html)}}</article>`;
}
