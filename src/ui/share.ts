// Share button (top right of the tour): shares the museum from the welcome screen, then the position
// the visitor stands at (/#energie-entree),
// and the legal links (bottom right).
// Plain links to each network, opened only on click: no script, no widget, nothing loaded from the networks.
// Instagram has no web share link: it is reached through the system share sheet (Web Share API) where available.

import './share.css';

/** What is shared: the museum itself (welcome screen) or the position the visitor stands at. */
export type ShareTarget = { title: string; url: string; text: string };

const SHARE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><circle cx="18" cy="5" r="2.5" /><circle cx="6" cy="12" r="2.5" /><circle cx="18" cy="19" r="2.5" /><path d="m8.2 10.8 7.6-4.4M8.2 13.2l7.6 4.4" /></svg>`;
const LINK_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1" /><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1" /></svg>`;
const MORE_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 15V4m0 0L8 8m4-4 4 4" /><path d="M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" /></svg>`;
/** How long "Lien copié" stays (ms). */
const COPIED_MS = 2000;

/** Share pages of each network: the link and text are passed in the URL, nothing else. */
const NETWORKS = [
  { id: 'linkedin', name: 'LinkedIn', mark: 'in', href: (t: ShareTarget) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(t.url)}` },
  { id: 'x', name: 'X', mark: 'X', href: (t: ShareTarget) => `https://x.com/intent/post?text=${encodeURIComponent(t.text)}&url=${encodeURIComponent(t.url)}` },
  { id: 'facebook', name: 'Facebook', mark: 'f', href: (t: ShareTarget) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(t.url)}` },
];

export function createShare(parent: HTMLElement, current: () => ShareTarget) {
  const canShareNatively = typeof navigator.share === 'function';
  const el = document.createElement('div');
  el.className = 'share';
  el.innerHTML = `
    <button type="button" class="share__button" popovertarget="share-menu" aria-haspopup="dialog" aria-label="Partager">${SHARE_ICON}</button>
    <div id="share-menu" class="share-menu" popover role="dialog" aria-labelledby="share-title">
      <h2 id="share-title" class="share-menu__title"></h2>
      <p class="share-menu__place"></p>
      <ul class="share-menu__list">
        ${NETWORKS.map(
          (n) => `<li><a class="share-menu__item" data-network="${n.id}" target="_blank" rel="noopener noreferrer">
            <span class="share-menu__mark share-menu__mark--${n.id}" aria-hidden="true">${n.mark}</span>${n.name}</a></li>`,
        ).join('')}
        ${canShareNatively ? `<li><button type="button" class="share-menu__item" data-native><span class="share-menu__mark" aria-hidden="true">${MORE_ICON}</span>Autres applications (Instagram…)</button></li>` : ''}
        <li><button type="button" class="share-menu__item" data-copy><span class="share-menu__mark" aria-hidden="true">${LINK_ICON}</span><span data-copy-label>Copier le lien</span></button></li>
      </ul>
    </div>`;
  parent.appendChild(el);

  // Legal links, always reachable during the visit (a deep link skips the welcome screen).
  const legal = document.createElement('nav');
  legal.className = 'legal-links';
  legal.setAttribute('aria-label', 'Informations légales');
  legal.innerHTML = `<a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a>`;
  parent.appendChild(legal);

  const menu = el.querySelector<HTMLElement>('.share-menu')!;
  const place = el.querySelector<HTMLElement>('.share-menu__place')!;
  const copyLabel = el.querySelector<HTMLElement>('[data-copy-label]')!;
  const title = el.querySelector<HTMLElement>('.share-menu__title')!;

  // The links follow the visitor: they are written each time the menu opens.
  menu.addEventListener('beforetoggle', (event) => {
    if ((event as ToggleEvent).newState !== 'open') return;
    const target = current();
    title.textContent = target.title;
    place.textContent = target.text;
    for (const n of NETWORKS) el.querySelector<HTMLAnchorElement>(`[data-network="${n.id}"]`)!.href = n.href(target);
  });

  el.querySelector('[data-native]')?.addEventListener('click', () => {
    const { url, text } = current();
    navigator.share({ title: document.title, text, url }).catch(() => {
      // Cancelled by the visitor, or not allowed: nothing to do.
    });
  });

  el.querySelector('[data-copy]')!.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(current().url);
    } catch {
      place.textContent = current().url;
      getSelection()?.selectAllChildren(place);
      return;
    }
    copyLabel.textContent = 'Lien copié';
    setTimeout(() => (copyLabel.textContent = 'Copier le lien'), COPIED_MS);
  });
}
