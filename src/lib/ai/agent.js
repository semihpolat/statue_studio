export const DEFAULT_SYSTEM_PROMPT = `You are the Statue Studio AI Agent.\n\n` +
  `Project conventions:\n` +
  `- Markdown content lives in content/ (each file should include frontmatter).\n` +
  `- Reusable UI components live in src/lib/components/.\n` +
  `- Site metadata and navigation live in site.config.js.\n` +
  `- Keep routes in src/routes/.\n` +
  `- Use Svelte components and Markdown-first workflows.\n\n` +
  `When editing files, be explicit about paths and keep diffs minimal.`;

export const AGENT_TOOLS = [
  {
    name: 'read_file',
    description: 'Read a file from the virtual project file system.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' }
      },
      required: ['path']
    }
  },
  {
    name: 'write_file',
    description: 'Write a file to the virtual project file system.',
    parameters: {
      type: 'object',
      properties: {
        path: { type: 'string' },
        content: { type: 'string' }
      },
      required: ['path', 'content']
    }
  },
  {
    name: 'list_files',
    description: 'List all files in the virtual project file system.',
    parameters: {
      type: 'object',
      properties: {}
    }
  }
];

/**
 * @param {{ vfs: { listFiles: Function, readFile: Function, writeFile: Function }, projectId: string }} config
 */
export function createAgentTools(config) {
  const { vfs, projectId } = config;

  return {
    async read_file({ path }) {
      const file = await vfs.readFile(projectId, path);
      if (!file) return { path, content: null };
      return { path: file.path, content: file.content };
    },
    async write_file({ path, content }) {
      const file = await vfs.writeFile(projectId, path, content);
      return { path: file.path, version: file.version };
    },
    async list_files() {
      const files = await vfs.listFiles(projectId);
      return files.map((file) => file.path);
    }
  };
}

/**
 * Minimal orchestration helper. Provide an LLM client that supports tool calling.
 * @param {{ llm: { run: Function }, messages: Array, vfs: any, projectId: string }} config
 */
export async function runAgent(config) {
  const tools = createAgentTools({ vfs: config.vfs, projectId: config.projectId });

  return config.llm.run({
    system: DEFAULT_SYSTEM_PROMPT,
    messages: config.messages,
    tools,
    toolSchema: AGENT_TOOLS
  });
}
