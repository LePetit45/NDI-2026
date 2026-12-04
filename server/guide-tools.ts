// Tools of the AI guide: the guide is a client of the museum's own MCP server (spec § 5.1), connected in process.
// Whatever the guide can do, an external AI can do too, and the other way round.
// The visit code is not a parameter the model sees: the server fills it in with the visit the chat belongs to,
// so that a visitor's messages can only ever act on their own visit.

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from './mcp.ts';
import type { ToolSpec } from './openrouter.ts';
import type { Context } from './tour.ts';

/** Tool parameter filled in by the server. */
const CODE_PARAM = 'code';
/** Longest tool result passed back to the model (characters). */
const MAX_RESULT_CHARS = 12_000;

export type GuideTools = {
  /** The tools as the model sees them (OpenAI function format), without the visit code. */
  specs: ToolSpec[];
  /** Calls a tool for a visit. Never throws for a bad call: the error text goes back to the model. */
  call(name: string, args: string, visitCode: string): Promise<{ text: string; isError: boolean }>;
  close(): Promise<void>;
};

export async function connectGuideTools(ctx: Context): Promise<GuideTools> {
  const server = createMcpServer(ctx);
  const client = new Client({ name: 'musee-guide', version: '0.1.0' });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  await client.connect(clientSide);

  const { tools } = await client.listTools();
  const needsCode = new Set<string>();
  const specs: ToolSpec[] = tools.map((tool) => {
    const { properties = {}, required = [], ...schema } = tool.inputSchema as {
      properties?: Record<string, unknown>;
      required?: string[];
    };
    if (CODE_PARAM in properties) needsCode.add(tool.name);
    const { [CODE_PARAM]: _code, ...visible } = properties;
    return {
      type: 'function',
      function: {
        name: tool.name,
        description: tool.description ?? tool.title ?? tool.name,
        parameters: { ...schema, type: 'object', properties: visible, required: required.filter((p) => p !== CODE_PARAM) },
      },
    };
  });
  const known = new Set(tools.map((t) => t.name));

  async function call(name: string, rawArgs: string, visitCode: string) {
    if (!known.has(name)) return { text: `Outil inconnu : "${name}".`, isError: true };
    let args: Record<string, unknown>;
    try {
      const parsed: unknown = rawArgs.trim() ? JSON.parse(rawArgs) : {};
      if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) throw new Error('not an object');
      args = parsed as Record<string, unknown>;
    } catch {
      return { text: 'Arguments invalides : un objet JSON est attendu.', isError: true };
    }
    // Always the chat's own visit, whatever the model wrote.
    delete args[CODE_PARAM];
    if (needsCode.has(name)) args[CODE_PARAM] = visitCode;

    try {
      const result = await client.callTool({ name, arguments: args });
      const text = (result.content as { type: string; text?: string }[])
        .map((part) => (part.type === 'text' ? (part.text ?? '') : ''))
        .join('\n');
      return { text: text.slice(0, MAX_RESULT_CHARS), isError: result.isError === true };
    } catch (error) {
      // Input validation errors of the MCP server end up here.
      return { text: `Appel refusé : ${(error as Error).message}`, isError: true };
    }
  }

  return {
    specs,
    call,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}
