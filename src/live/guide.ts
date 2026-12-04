// AI guide (spec § 5.3), browser side: asks the server's guide about the current visit and reads the streamed answer.
// The conversation is kept in the browser (the server stores nothing) and sent with each message.

export type GuideMessage = { role: 'user' | 'assistant'; content: string };

export type AskOptions = {
  /** A piece of the answer. */
  onText: (text: string) => void;
  /** The guide is using a tool (searching the museum, moving the visitor…). */
  onAction?: (tool: string) => void;
  signal?: AbortSignal;
};

/** Messages sent to the server: the most recent ones (the server trims them further). */
const SENT_MESSAGES = 20;

/** An error to show the visitor as is (French message from the server). */
export class GuideError extends Error {
  override name = 'GuideError';
}

/** Whether the server has a guide (an OpenRouter key). */
export async function guideEnabled(): Promise<boolean> {
  try {
    const response = await fetch('/api/guide');
    return response.ok && ((await response.json()) as { enabled?: unknown }).enabled === true;
  } catch {
    return false;
  }
}

/** Sends the conversation, whose last message is the visitor's, and streams the guide's answer. */
export async function askGuide(code: string, messages: GuideMessage[], { onText, onAction, signal }: AskOptions): Promise<void> {
  const response = await fetch(`/api/visits/${encodeURIComponent(code)}/guide`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: messages.slice(-SENT_MESSAGES) }),
    signal,
  });
  if (!response.ok || !response.body) throw new GuideError(await errorMessage(response));

  const decoder = new TextDecoder();
  let buffer = '';
  let done = false;
  for await (const bytes of response.body) {
    buffer += decoder.decode(bytes, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n\n')) >= 0) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const raw = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || raw === undefined) continue;
      const data = JSON.parse(raw) as { text?: unknown; tool?: unknown; message?: unknown };
      if (event === 'text' && typeof data.text === 'string') onText(data.text);
      else if (event === 'action' && typeof data.tool === 'string') onAction?.(data.tool);
      else if (event === 'error') throw new GuideError(typeof data.message === 'string' ? data.message : FALLBACK);
      else if (event === 'done') done = true;
    }
  }
  if (!done) throw new GuideError(FALLBACK);
}

const FALLBACK = 'La réponse a été interrompue. Réessaie dans un instant.';

async function errorMessage(response: Response): Promise<string> {
  try {
    const { message } = (await response.json()) as { message?: unknown };
    if (typeof message === 'string' && message) return message;
  } catch {
    // Not JSON.
  }
  return FALLBACK;
}
