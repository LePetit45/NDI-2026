// Chat model behind the AI guide: OpenRouter's chat completions API (OpenAI compatible), streamed, with tool calls.
// The guide only depends on the `ChatModel` type, so that tests can replace the model with a script.

export type ToolCall = { id: string; type: 'function'; function: { name: string; arguments: string } };

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string };

export type ToolSpec = {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
};

export type ChatRequest = {
  messages: ChatMessage[];
  tools: ToolSpec[];
  /** `none`: the model must answer in text (last round). */
  toolChoice: 'auto' | 'none';
  maxTokens: number;
};

/** What a model call yields: pieces of text as they come, then the tool calls it asks for, if any. */
export type ChatEvent = { type: 'text'; text: string } | { type: 'tool_calls'; calls: ToolCall[] };

export type ChatModel = (request: ChatRequest, signal: AbortSignal) => AsyncIterable<ChatEvent>;

export type OpenRouterOptions = {
  apiKey: string;
  model: string;
  /** Public URL of the site, sent as HTTP-Referer (OpenRouter's app attribution). */
  referer?: string;
  fetch?: typeof fetch;
};

const ENDPOINT = 'https://openrouter.ai/api/v1/chat/completions';

/**
 * Visitors' messages must not be used for training: only providers that do not collect data may serve the guide.
 * OpenRouter fails the request if no such provider serves the model. Zero data retention (`zdr: true`) is not
 * required: the chosen model (qwen/qwen3.8-flash) has no such provider with tool calling.
 */
export const PROVIDER_POLICY = { data_collection: 'deny' } as const;

export class ModelError extends Error {
  override name = 'ModelError';
}

/** Shape of a streamed chunk, as far as the guide reads it. */
type Chunk = {
  error?: { message?: string };
  choices?: {
    delta?: {
      content?: string | null;
      tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[];
    };
  }[];
};

export function openRouterModel({ apiKey, model, referer, fetch: fetchImpl = fetch }: OpenRouterOptions): ChatModel {
  return async function* chat(request, signal) {
    const response = await fetchImpl(ENDPOINT, {
      method: 'POST',
      signal,
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'X-Title': "Musée des Réussites de l'Humanité",
        ...(referer ? { 'HTTP-Referer': referer } : {}),
      },
      body: JSON.stringify({
        model,
        messages: request.messages,
        tools: request.tools,
        tool_choice: request.toolChoice,
        max_tokens: request.maxTokens,
        temperature: 0.6,
        stream: true,
        provider: PROVIDER_POLICY,
      }),
    });
    if (!response.ok || !response.body) {
      const detail = await response.text().catch(() => '');
      throw new ModelError(`OpenRouter answered ${response.status}: ${detail.slice(0, 300)}`);
    }

    // Tool calls arrive in pieces, keyed by their index.
    const calls: ToolCall[] = [];
    for await (const chunk of sseData(response.body)) {
      if (chunk.error) throw new ModelError(`OpenRouter stream error: ${chunk.error.message ?? 'unknown'}`);
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      if (delta.content) yield { type: 'text', text: delta.content };
      for (const part of delta.tool_calls ?? []) {
        const call = (calls[part.index] ??= { id: '', type: 'function', function: { name: '', arguments: '' } });
        if (part.id) call.id = part.id;
        if (part.function?.name) call.function.name += part.function.name;
        if (part.function?.arguments) call.function.arguments += part.function.arguments;
      }
    }
    const complete = calls.filter(Boolean).map((call, i) => ({ ...call, id: call.id || `call_${i}` }));
    if (complete.length > 0) yield { type: 'tool_calls', calls: complete };
  };
}

/** Parses a Server-Sent Events body into the JSON of its `data:` lines, until `[DONE]`. Comments are skipped. */
export async function* sseData(body: ReadableStream<Uint8Array>): AsyncGenerator<Chunk> {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const bytes of body) {
    buffer += decoder.decode(bytes, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end).trimEnd();
      buffer = buffer.slice(end + 1);
      if (!line.startsWith('data:')) continue;
      const data = line.slice(5).trim();
      if (data === '[DONE]') return;
      try {
        yield JSON.parse(data) as Chunk;
      } catch {
        // A malformed line is skipped.
      }
    }
  }
}
