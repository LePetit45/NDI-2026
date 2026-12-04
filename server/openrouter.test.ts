// OpenRouter client: request shape and parsing of the streamed answer (text pieces and tool calls).

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ModelError, openRouterModel, type ChatEvent } from './openrouter.ts';

/** A fetch that answers with these SSE lines, sent in small pieces, and records the request. */
function fakeFetch(lines: string[], status = 200) {
  const seen: { url: string; init: RequestInit }[] = [];
  const impl = (async (url: string, init: RequestInit) => {
    seen.push({ url, init });
    const body = lines.join('\n') + '\n';
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        const bytes = new TextEncoder().encode(body);
        for (let i = 0; i < bytes.length; i += 7) controller.enqueue(bytes.slice(i, i + 7));
        controller.close();
      },
    });
    return new Response(stream, { status });
  }) as unknown as typeof fetch;
  return { impl, seen };
}

const data = (chunk: unknown) => `data: ${JSON.stringify(chunk)}`;
const request = { messages: [{ role: 'user' as const, content: 'Salut' }], tools: [], toolChoice: 'auto' as const, maxTokens: 100 };

async function collect(model: ReturnType<typeof openRouterModel>): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of model(request, new AbortController().signal)) events.push(event);
  return events;
}

test('text pieces are yielded as they come; comments and [DONE] are handled', async () => {
  const { impl, seen } = fakeFetch([
    ': OPENROUTER PROCESSING',
    '',
    data({ choices: [{ delta: { role: 'assistant', content: 'Bon' } }] }),
    '',
    data({ choices: [{ delta: { content: 'jour !' } }] }),
    '',
    'data: [DONE]',
  ]);
  const events = await collect(openRouterModel({ apiKey: 'test-key', model: 'some/model', referer: 'https://musee.test', fetch: impl }));
  assert.deepEqual(events, [
    { type: 'text', text: 'Bon' },
    { type: 'text', text: 'jour !' },
  ]);

  const { init } = seen[0]!;
  const headers = init.headers as Record<string, string>;
  assert.equal(headers.Authorization, 'Bearer test-key');
  assert.equal(headers['HTTP-Referer'], 'https://musee.test');
  const body = JSON.parse(init.body as string);
  assert.equal(body.model, 'some/model');
  assert.equal(body.stream, true);
  assert.equal(body.max_tokens, 100);
  // Visitors' messages are never used for training.
  assert.deepEqual(body.provider, { data_collection: 'deny' });
});

test('tool calls sent in pieces are put back together', async () => {
  const { impl } = fakeFetch([
    data({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'a', function: { name: 'move_visitor', arguments: '{"desti' } }] } }] }),
    data({ choices: [{ delta: { tool_calls: [{ index: 1, id: 'b', function: { name: 'list_rooms', arguments: '' } }] } }] }),
    data({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'nation":"espace"}' } }] } }] }),
    data({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] }),
    'data: [DONE]',
  ]);
  const events = await collect(openRouterModel({ apiKey: 'k', model: 'm', fetch: impl }));
  assert.deepEqual(events, [
    {
      type: 'tool_calls',
      calls: [
        { id: 'a', type: 'function', function: { name: 'move_visitor', arguments: '{"destination":"espace"}' } },
        { id: 'b', type: 'function', function: { name: 'list_rooms', arguments: '' } },
      ],
    },
  ]);
});

test('an HTTP error or an error in the stream throws', async () => {
  await assert.rejects(collect(openRouterModel({ apiKey: 'k', model: 'm', fetch: fakeFetch(['{}'], 401).impl })), ModelError);
  const { impl } = fakeFetch([data({ error: { message: 'overloaded' } })]);
  await assert.rejects(collect(openRouterModel({ apiKey: 'k', model: 'm', fetch: impl })), /overloaded/);
});
