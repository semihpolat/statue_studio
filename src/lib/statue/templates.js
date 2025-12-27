const CORE_FILES = [
  {
    path: 'src/lib/index.css',
    content: `@import "tailwindcss";
@import "./themes/black-white.css";
/* Tailwind v4 content config - scans src directory for classes */
@source "../";

/* Theme selection - Import your desired theme (development mode uses direct src path)
example: @import "./themes/black-white.css"; to the 2nd line */

/* Other theme options:
@import "statue-ssg/src/lib/themes/black-white.css";
@import "statue-ssg/src/lib/themes/red.css";
@import "statue-ssg/src/lib/themes/orange.css";
@import "statue-ssg/src/lib/themes/green.css";
@import "statue-ssg/src/lib/themes/purple.css";
@import "statue-ssg/src/lib/themes/cyan.css";
@import "statue-ssg/src/lib/themes/pink.css";
*/

/* Base element defaults using tokens */
:root {
  color-scheme: dark;
}

/* Optional utilities for smooth rendering */
@layer utilities {
  .bg-surface { background-color: var(--color-card); }
  .glass-bg { background-color: color-mix(in srgb, var(--color-card) 78%, transparent); }
  .glass-border { border-color: color-mix(in srgb, var(--color-border) 70%, transparent); }
}
`
  },
  {
    path: 'src/lib/themes/black-white.css',
    content: `/* Black & White Theme */
@theme {
  /* Core palette - Black & White Theme */
  --color-background: #000000; /* Black */
  --color-card: #1a1a1a;       /* Dark gray */
  --color-border: #333333;     /* Medium dark gray */
  --color-foreground: #ffffff; /* White */
  --color-muted: #999999;      /* Medium gray */

  /* Brand colors - Gray tones */
  --color-primary: #ffffff;    /* White */
  --color-secondary: #cccccc;  /* Light gray */
  --color-accent: #666666;     /* Medium gray */
  
  /* Text colors for different surfaces */
  --color-on-primary: #000000;   /* Text on primary button - black */
  --color-on-background: #ffffff; /* Contrast text on background - white */

  /* Hero gradients - Black tones */
  --color-hero-from: #000000;
  --color-hero-via: #1a1a1a;
  --color-hero-to: #000000;

  /* Prose overrides for better visibility */
  --color-prose-link: #8DA2C8;    /* Distinct light gray for links */
  --color-prose-code-bg: #333333; /* Lighter background for code blocks */
  --color-prose-pre-bg: #333333;  /* Lighter background for pre blocks */
}
`
  }
];

const BLOG_TEMPLATE_FILES = [
  {
    path: 'src/routes/+layout.svelte',
    content: `<script>
  import '../lib/index.css';
</script>

<div class="max-w-3xl mx-auto px-4 font-sans text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 min-h-screen">
  <header class="py-8 flex justify-between items-center border-b border-slate-200 dark:border-slate-800 mb-8">
    <a href="/" class="text-xl font-bold hover:text-blue-600 transition-colors">My Blog</a>
    <nav class="space-x-6">
      <a href="/" class="hover:text-blue-600 transition-colors">Home</a>
      <a href="/blog" class="hover:text-blue-600 transition-colors">Articles</a>
    </nav>
  </header>

  <main>
    <slot />
  </main>

  <footer class="py-12 text-center text-sm text-slate-500 mt-12 border-t border-slate-200 dark:border-slate-800">
    &copy; {new Date().getFullYear()} My Personal Blog. Built with Statue.
  </footer>
</div>
`
  },
  {
    path: 'src/routes/+page.svelte',
    content: `<script>
  // Landing page
</script>

<svelte:head>
  <title>Home - My Blog</title>
</svelte:head>

<section class="py-12">
  <h1 class="text-4xl font-extrabold mb-6 tracking-tight">Hi, I'm a Developer.</h1>
  <p class="text-xl text-slate-600 dark:text-slate-400 leading-relaxed mb-8">
    I build things for the web. This is a minimal blog template focusing on content and readability.
    I write about JavaScript, Svelte, and Static Site Generators.
  </p>
  
  <a href="/blog" class="inline-block bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium transition-colors">
    Read my posts &rarr;
  </a>
</section>
`
  },
  {
    path: 'src/routes/blog/+page.svelte',
    content: `<script>
  export let data;
  const { posts } = data;
</script>

<svelte:head>
  <title>Articles - My Blog</title>
</svelte:head>

<h1 class="text-3xl font-bold mb-8">Latest Articles</h1>

<div class="grid gap-8">
  {#each posts as post}
    <article class="group">
      <a href={post.url} class="block">
        <h2 class="text-2xl font-semibold mb-2 group-hover:text-blue-600 transition-colors">{post.metadata.title}</h2>
        <div class="text-slate-500 text-sm mb-3">{post.metadata.date || 'No date'}</div>
        <p class="text-slate-600 dark:text-slate-400 leading-relaxed">
          {post.metadata.description}
        </p>
      </a>
    </article>
  {/each}
</div>
`
  },
  {
    path: 'src/routes/blog/+page.server.js',
    content: `import { getAllContent } from 'statue-ssg/cms/content-processor';

export const load = async () => {
  // Get all content and filter for blog posts
  const allContent = getAllContent();
  const posts = allContent.filter(item => item.mainDirectory === 'blog');
  
  return {
    posts
  };
};
`
  },
  {
    path: 'src/routes/blog/[slug]/+page.svelte',
    content: `<script>
  export let data;
  const { post } = data;
</script>

<svelte:head>
  <title>{post.metadata.title}</title>
</svelte:head>

<article class="prose dark:prose-invert prose-lg max-w-none">
  <header class="mb-8 not-prose">
    <h1 class="text-4xl font-bold mb-2">{post.metadata.title}</h1>
    <div class="text-slate-500">{post.metadata.date}</div>
  </header>
  
  <!-- Render HTML content -->
  {@html post.content}
</article>
`
  },
  {
    path: 'src/routes/blog/[slug]/+page.server.js',
    content: `import { getContentByUrl } from 'statue-ssg/cms/content-processor';
import { error } from '@sveltejs/kit';

export const load = async ({ params }) => {
  const url = "/blog/" + params.slug;
  const post = getContentByUrl(url);

  if (!post) {
    throw error(404, 'Post not found');
  }

  return {
    post
  };
};
`
  },
  {
    path: 'site.config.js',
    content: `export default {
  site: {
    name: 'My Personal Blog',
    description: 'Thoughts on code and life.',
    url: 'https://example.com',
    author: 'Developer'
  },
  contact: { address: {} },
  social: {},
  legal: { doNotSell: {} }
};
`
  },
  {
    path: 'content/blog/hello-world.md',
    content: `---
title: Hello World
date: 2023-10-27
description: This is my first post using the Statue blog template.
author: Dev
---

# Welcome to my blog

This is a simple markdown post.

- It supports lists
- **Bold text**
- And more...

Enjoy reading!
`
  }
];

export const STATUE_TEMPLATES = {
  blog: {
    id: 'blog',
    label: 'Blog',
    description: 'Minimal blog template with markdown posts.',
    files: [...CORE_FILES, ...BLOG_TEMPLATE_FILES]
  }
};

export function listTemplates() {
  return Object.values(STATUE_TEMPLATES).map(({ id, label, description }) => ({
    id,
    label,
    description
  }));
}

export function getTemplateFiles(templateId) {
  const template = STATUE_TEMPLATES[templateId];
  if (!template) {
    throw new Error(`Unknown template: ${templateId}`);
  }
  return template.files.map((file) => ({
    path: file.path,
    content: file.content
  }));
}

export async function seedTemplate({ vfs, projectId, templateId }) {
  const files = getTemplateFiles(templateId);
  for (const file of files) {
    await vfs.writeFile(projectId, file.path, file.content);
  }
  return files.length;
}
