// AI guide chat (spec V12, § 5.3): a button at the bottom left (next to the plan button on mobile) opens a chat
// panel floating above it. The guide only speaks when spoken to; the conversation is kept in the browser.

import { askGuide, GuideError, guideEnabled, type GuideMessage } from '../live/guide.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './chat.css';

export type Chat = ReturnType<typeof createChat>;

export type ChatOptions = {
  /** Current visit code, or null while the visit is not ready. */
  code: () => string | null;
};

const STORAGE_KEY = 'musee.guide';
/** Messages kept in the browser. */
const KEPT_MESSAGES = 40;
/** Same limit as the server (`GUIDE_LIMITS.userChars`). */
const MAX_CHARS = 1000;
/** Time for a bubble to grow to fit a new piece of the answer (ms). */
const BUBBLE_GROW_MS = 250;
/** Tallest input before it scrolls (px). */
const MAX_INPUT_HEIGHT = 120;

const SUGGESTIONS = [
  "Qu'est-ce que je regarde\u00a0?",
  "Emmène-moi voir une réussite de l'espace",
  'Quelle est la réussite la plus ancienne du musée\u00a0?',
];

/** What the visitor sees while the guide uses a tool (MCP tool names, server/mcp.ts). */
const ACTION_TEXT: Record<string, string> = {
  list_rooms: 'Je regarde le plan du musée…',
  search_exhibits: 'Je cherche dans les collections…',
  get_exhibit: 'Je lis la fiche…',
  get_visit_state: 'Je regarde où tu es…',
  move_visitor: 'En route !',
  open_exhibit: "J'ouvre la fiche…",
};

const ICONS = {
  chat: `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H11l-4.5 3.5V17H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z" /></svg>`,
  close: `<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>`,
  reset: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v4h4" /></svg>`,
  send: `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M5 12h13M13 6l6 6-6 6" /></svg>`,
  stop: `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2" /></svg>`,
};

export function createChat(parent: HTMLElement, { code }: ChatOptions) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'chat-toggle';
  button.hidden = true;
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'chat');
  button.setAttribute('aria-label', 'Guide du musée');
  button.title = 'Guide du musée';
  button.innerHTML = ICONS.chat;
  parent.append(button);

  const el = document.createElement('section');
  el.id = 'chat';
  el.className = 'chat';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'chat-title');
  el.inert = true;
  el.innerHTML = `
    <header class="chat__header">
      <h2 id="chat-title" class="chat__title">Ton guide</h2>
      <button type="button" class="chat__icon" data-reset aria-label="Nouvelle conversation" title="Nouvelle conversation">${ICONS.reset}</button>
      <button type="button" class="chat__icon" data-close aria-label="Fermer le guide">${ICONS.close}</button>
    </header>
    <div class="chat__scroll">
      <div class="chat__intro">
        <p>Salut ! Je connais toutes les vitrines du musée. Demande-moi ce que tu veux savoir, ou dis-moi où tu veux aller : je t'y emmène.</p>
        <ul class="chat__suggestions"></ul>
      </div>
      <ol class="chat__log" aria-live="polite"></ol>
      <p class="chat__status" role="status"></p>
    </div>
    <form class="chat__form">
      <textarea class="chat__input" rows="1" maxlength="${MAX_CHARS}" placeholder="Écris ton message…" aria-label="Ton message au guide" aria-describedby="chat-privacy"></textarea>
      <button type="submit" class="chat__send" aria-label="Envoyer">${ICONS.send}</button>
    </form>
    <p id="chat-privacy" class="chat__privacy">N'écrivez pas d'informations personnelles.</p>`;
  parent.append(el);

  const part = <T extends HTMLElement>(selector: string) => el.querySelector<T>(selector)!;
  const scroller = part('.chat__scroll');
  const intro = part('.chat__intro');
  const log = part<HTMLOListElement>('.chat__log');
  const status = part('.chat__status');
  const form = part<HTMLFormElement>('.chat__form');
  const input = part<HTMLTextAreaElement>('.chat__input');
  const send = part<HTMLButtonElement>('.chat__send');

  for (const text of SUGGESTIONS) {
    const item = document.createElement('li');
    const suggestion = document.createElement('button');
    suggestion.type = 'button';
    suggestion.className = 'chat__suggestion';
    suggestion.textContent = text;
    suggestion.addEventListener('click', () => void submit(text));
    item.append(suggestion);
    part('.chat__suggestions').append(item);
  }

  let messages: GuideMessage[] = load();
  let answering: AbortController | null = null;
  let isOpen = false;
  messages.forEach((m) => addBubble(m.role, m.content));
  updateIntro();
  fitInput();

  button.addEventListener('click', () => (isOpen ? close() : open()));
  part('[data-close]').addEventListener('click', () => close());
  part('[data-reset]').addEventListener('click', () => reset());
  el.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    // The sheet also closes on Escape: here it only closes the chat.
    event.stopPropagation();
    close();
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (answering) answering.abort();
    else void submit(input.value);
  });
  input.addEventListener('keydown', (event) => {
    // Enter sends, Shift+Enter goes to a new line.
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  input.addEventListener('input', fitInput);

  function open() {
    isOpen = true;
    el.inert = false;
    el.classList.add('chat--open');
    button.setAttribute('aria-expanded', 'true');
    scrollDown();
    input.focus({ preventScroll: true });
  }

  function close() {
    isOpen = false;
    el.classList.remove('chat--open');
    el.inert = true;
    button.setAttribute('aria-expanded', 'false');
    if (el.contains(document.activeElement) || document.activeElement === document.body) button.focus({ preventScroll: true });
  }

  function reset() {
    answering?.abort();
    messages = [];
    save();
    log.replaceChildren();
    status.textContent = '';
    updateIntro();
    input.focus();
  }

  async function submit(raw: string) {
    const text = raw.trim().slice(0, MAX_CHARS);
    const visit = code();
    if (!text || answering) return;
    if (!visit) {
      status.textContent = 'Connexion au musée en cours, réessaie dans un instant.';
      return;
    }

    input.value = '';
    fitInput();
    messages.push({ role: 'user', content: text });
    addBubble('user', text).classList.add('chat__msg--new');
    updateIntro();
    save();

    const bubble = addBubble('assistant', '');
    bubble.classList.add('chat__msg--new', 'chat__msg--pending');
    let answer = '';
    const controller = new AbortController();
    answering = controller;
    setAnswering(true);
    status.textContent = '';

    try {
      await askGuide(visit, messages, {
        signal: controller.signal,
        onText(piece) {
          answer += piece;
          // Each new piece of text fades in, and the bubble grows smoothly around it. The pieces stay once the
          // answer is complete: joined into one text, the lines could break differently and the bubble would jump.
          grow(bubble, () => {
            bubble.classList.remove('chat__msg--pending');
            const text = frenchSpaces(piece);
            // A piece starting with "?" (…): the space that ends the previous one must not break either.
            const previous = bubble.lastChild;
            if (PUNCTUATION.test(text) && previous?.textContent?.endsWith(' '))
              previous.textContent = `${previous.textContent.slice(0, -1)}\u00a0`;
            const span = document.createElement('span');
            span.className = 'chat__piece';
            span.textContent = text;
            bubble.append(span);
          });
          status.textContent = '';
          scrollDown();
        },
        onAction(tool) {
          status.textContent = ACTION_TEXT[tool] ?? 'Je réfléchis…';
          scrollDown();
        },
      });
      status.textContent = '';
    } catch (error) {
      if (controller.signal.aborted) status.textContent = answer ? '' : 'Réponse annulée.';
      else status.textContent = error instanceof GuideError ? error.message : 'Le guide ne répond pas. Vérifie ta connexion et réessaie.';
    } finally {
      answering = null;
      setAnswering(false);
      bubble.classList.remove('chat__msg--pending');
      if (answer.trim()) messages.push({ role: 'assistant', content: answer });
      else {
        bubble.remove();
        // No answer: the question goes back to the input, so that it can be sent again.
        messages.pop();
        log.lastElementChild?.remove();
        if (!input.value) input.value = text;
        fitInput();
      }
      save();
      updateIntro();
      scrollDown();
    }
  }

  function addBubble(role: GuideMessage['role'], text: string): HTMLLIElement {
    const item = document.createElement('li');
    item.className = `chat__msg chat__msg--${role === 'user' ? 'user' : 'guide'}`;
    item.textContent = role === 'assistant' ? frenchSpaces(text) : text;
    log.append(item);
    scrollDown();
    return item;
  }

  /** Applies a change to a bubble, animating its size from the current one to the new one. */
  function grow(bubble: HTMLElement, change: () => void) {
    if (prefersReducedMotion()) return change();
    // Size as shown now, possibly in the middle of the previous growth.
    const from = bubble.getBoundingClientRect();
    bubble.getAnimations().forEach((a) => a instanceof CSSAnimation || a.cancel());
    change();
    const to = bubble.getBoundingClientRect();
    if (from.width === to.width && from.height === to.height) return;
    bubble.animate(
      [
        { width: `${from.width}px`, height: `${from.height}px` },
        { width: `${to.width}px`, height: `${to.height}px` },
      ],
      { duration: BUBBLE_GROW_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
    ).onfinish = scrollDown;
  }

  function setAnswering(on: boolean) {
    el.classList.toggle('chat--answering', on);
    send.innerHTML = on ? ICONS.stop : ICONS.send;
    send.setAttribute('aria-label', on ? 'Arrêter la réponse' : 'Envoyer');
  }

  function updateIntro() {
    intro.hidden = messages.length > 0;
  }

  /** Grows the input with its text, up to a few lines; a scrollbar only beyond that. */
  function fitInput() {
    input.style.height = 'auto';
    // box-sizing: border-box: the height includes the borders, scrollHeight does not.
    const height = input.scrollHeight + input.offsetHeight - input.clientHeight;
    input.style.height = `${Math.min(height, MAX_INPUT_HEIGHT)}px`;
    input.style.overflowY = height > MAX_INPUT_HEIGHT ? 'auto' : 'hidden';
  }

  function scrollDown() {
    scroller.scrollTop = scroller.scrollHeight;
  }

  function save() {
    messages = messages.slice(-KEPT_MESSAGES);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(messages));
    } catch {
      // Storage disabled or full: the conversation lasts as long as the page.
    }
  }

  // The button appears only if the server has a guide.
  void guideEnabled().then((enabled) => (button.hidden = !enabled));

  return { open, close };
}

/** Punctuation that takes a non-breaking space before it in French. */
const PUNCTUATION = /^[?!:;»]/;

/**
 * French typography: a non-breaking space before ? ! : ; » and after «, so that they never start a line.
 * Also keeps the line breaks of a streamed answer (made of pieces) the same as those of the finished text.
 */
function frenchSpaces(text: string): string {
  return text.replace(/ (?=[?!:;»])/g, '\u00a0').replace(/« /g, '«\u00a0');
}

/** The saved conversation, keeping only well-formed messages. */
function load(): GuideMessage[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(saved)) return [];
    return saved
      .filter(
        (m): m is GuideMessage =>
          typeof m === 'object' && m !== null && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string',
      )
      .slice(-KEPT_MESSAGES);
  } catch {
    return [];
  }
}
