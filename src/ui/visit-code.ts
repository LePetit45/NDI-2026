// Visit code (spec V11): a discreet chip at the top left of the tour, with a copy button,
// and a help popover explaining how to drive the visit from an AI assistant through the MCP server.

import type { LiveStatus } from '../live/visit.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './visit-code.css';

export type VisitCode = ReturnType<typeof createVisitCode>;

const COPY_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V6a2 2 0 0 1 2-2h8" /></svg>`;
const DONE_ICON = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5" /></svg>`;
/** How long a copy button shows its confirmation (ms). */
const COPIED_MS = 2000;

const STATUS_TEXT: Record<LiveStatus, string> = {
  connecting: 'Connexion au musée…',
  live: 'Connecté : votre IA peut piloter cette fenêtre.',
  offline: 'Connexion perdue, nouvelle tentative en cours…',
};

export function createVisitCode(parent: HTMLElement) {
  const mcpUrl = `${location.origin}/mcp`;
  const el = document.createElement('div');
  el.className = 'visit';
  el.hidden = true;
  el.innerHTML = `
    <button type="button" class="visit__chip" popovertarget="visit-help" aria-haspopup="dialog">
      <span class="visit__status" aria-hidden="true"></span>
      <span class="visit__label">Code de visite</span>
      <code class="visit__code" data-code></code>
    </button>
    <button type="button" class="visit__copy" data-copy="code" aria-label="Copier le code de visite">${COPY_ICON}</button>
    <div id="visit-help" class="visit-help" popover role="dialog" aria-labelledby="visit-help-title">
      <h2 id="visit-help-title" class="visit-help__title">Pilotez votre visite depuis votre IA</h2>
      <p>Branchez le serveur MCP du musée à votre assistant IA (Claude, ChatGPT, Cursor…), puis donnez-lui votre code de visite :
        il pourra vous guider en direct sur cet écran, vous emmener devant une exposition et en ouvrir la fiche.</p>
      <dl class="visit-help__fields">
        <dt>Code de visite</dt>
        <dd><code data-code></code><button type="button" class="visit__copy" data-copy="code" aria-label="Copier le code de visite">${COPY_ICON}</button></dd>
        <dt>Serveur MCP</dt>
        <dd><code data-url></code><button type="button" class="visit__copy" data-copy="url" aria-label="Copier l'adresse du serveur MCP">${COPY_ICON}</button></dd>
      </dl>
      <p class="visit-help__example">Essayez : « Mon code de visite est <span data-code></span>. Emmène-moi voir l'exposition la plus ancienne du musée. »</p>
      <p class="visit-help__status" role="status"></p>
    </div>
    <span class="visit__announce" aria-live="polite"></span>`;
  parent.appendChild(el);

  const chip = el.querySelector<HTMLButtonElement>('.visit__chip')!;
  const help = el.querySelector<HTMLElement>('.visit-help')!;
  const statusText = el.querySelector<HTMLElement>('.visit-help__status')!;
  const announce = el.querySelector<HTMLElement>('.visit__announce')!;
  el.querySelectorAll('[data-url]').forEach((node) => (node.textContent = mcpUrl));

  let code: string | null = null;

  el.querySelectorAll<HTMLButtonElement>('[data-copy]').forEach((button) =>
    button.addEventListener('click', () => {
      const isUrl = button.dataset.copy === 'url';
      const text = isUrl ? mcpUrl : code;
      if (text) void copy(text, button, isUrl ? 'Adresse copiée' : 'Code copié');
    }),
  );

  async function copy(text: string, button: HTMLButtonElement, done: string) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // No clipboard access (insecure context, permission): select the text so that it can be copied by hand.
      const target = button.closest('dd')?.querySelector('code') ?? el.querySelector('.visit__code');
      if (target) getSelection()?.selectAllChildren(target);
      return;
    }
    announce.textContent = done;
    button.innerHTML = DONE_ICON;
    button.classList.add('visit__copy--done');
    setTimeout(() => {
      button.innerHTML = COPY_ICON;
      button.classList.remove('visit__copy--done');
      announce.textContent = '';
    }, COPIED_MS);
  }

  /** Shows the visit code; a new code (expired visit) is briefly highlighted. */
  function setCode(next: string) {
    const changed = code !== null && code !== next;
    code = next;
    el.querySelectorAll('[data-code]').forEach((node) => (node.textContent = next));
    chip.setAttribute('aria-label', `Code de visite ${next}. Pilotez votre visite depuis votre IA`);
    el.hidden = false;
    if (changed && !prefersReducedMotion())
      chip.animate([{ boxShadow: '0 0 0 3px rgba(43, 40, 35, 0.6)' }, { boxShadow: '0 0 0 0 rgba(43, 40, 35, 0)' }], {
        duration: 1200,
        easing: 'ease-out',
      });
  }

  function setStatus(status: LiveStatus) {
    el.dataset.status = status;
    help.dataset.status = status;
    statusText.textContent = STATUS_TEXT[status];
  }

  setStatus('connecting');
  return { setCode, setStatus };
}
