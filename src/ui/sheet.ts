// Exhibit sheet (spec V7): side panel on desktop, bottom panel on mobile, with an opening animation.
// Closed by its button, `Escape`, or by the caller when the visitor changes position.

import type { Item, Room } from '../data/museum.ts';
import { isNarrowScreen, prefersReducedMotion } from '../viewer/motion.ts';
import './sheet.css';

export type Sheet = ReturnType<typeof createSheet>;

export type SheetOptions = {
  /** The sheet opened, switched to another item or closed. */
  onChange?: (itemId: string | null) => void;
};

export function createSheet(parent: HTMLElement, { onChange }: SheetOptions = {}) {
  const el = document.createElement('aside');
  el.className = 'sheet';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-labelledby', 'sheet-title');
  el.inert = true;
  el.innerHTML = `
    <button type="button" class="sheet__handle" aria-label="Fermer la fiche"></button>
    <button type="button" class="sheet__close" aria-label="Fermer la fiche">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <div class="sheet__content">
      <figure class="sheet__visual"></figure>
      <div class="sheet__body">
        <p class="sheet__meta"><span class="sheet__room"></span><span class="sheet__year"></span></p>
        <h2 id="sheet-title" class="sheet__title"></h2>
        <p class="sheet__authors"></p>
        <p class="sheet__summary"></p>
        <div class="sheet__anecdote">
          <h3>Le saviez-vous ?</h3>
          <p class="sheet__anecdote-text"></p>
        </div>
      </div>
    </div>`;
  parent.appendChild(el);

  const part = <T extends HTMLElement>(selector: string) => el.querySelector<T>(selector)!;
  const content = part('.sheet__content');
  const visual = part('.sheet__visual');
  el.querySelectorAll('button').forEach((button) => button.addEventListener('click', () => close()));

  let openItem: string | null = null;
  /** Element focused before the sheet opened, to give the focus back on close. */
  let returnFocus: HTMLElement | null = null;

  function fill(item: Item, room: Room) {
    el.style.setProperty('--c', room.color);
    part('.sheet__room').textContent = room.name;
    part('.sheet__year').textContent = String(item.year);
    part('.sheet__title').textContent = item.title;
    part('.sheet__authors').textContent = item.authors;
    part('.sheet__summary').textContent = item.summary;
    part('.sheet__anecdote-text').textContent = item.anecdote;

    visual.replaceChildren();
    visual.classList.toggle('sheet__visual--empty', !item.image);
    if (item.image) {
      const img = document.createElement('img');
      img.src = item.image;
      img.alt = '';
      visual.append(img);
    } else {
      const year = document.createElement('span');
      year.className = 'sheet__visual-year';
      year.textContent = String(item.year);
      visual.append(year);
    }
    content.scrollTop = 0;
  }

  /** Opens the sheet of an item, or switches to it if another sheet is already open. */
  function open(item: Item, room: Room) {
    if (openItem === item.id) return;
    const wasOpen = openItem !== null;
    openItem = item.id;
    fill(item, room);
    onChange?.(openItem);

    if (wasOpen) {
      if (!prefersReducedMotion())
        content.animate(
          [
            { opacity: 0, transform: 'translateY(8px)' },
            { opacity: 1, transform: 'none' },
          ],
          { duration: 300, easing: 'ease-out' },
        );
      return;
    }
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    el.inert = false;
    el.classList.add('sheet--open');
    part<HTMLButtonElement>('.sheet__close').focus({ preventScroll: true });
  }

  function close() {
    if (openItem === null) return;
    openItem = null;
    onChange?.(null);
    const hadFocus = el.contains(document.activeElement);
    el.classList.remove('sheet--open');
    el.inert = true;
    if (hadFocus) returnFocus?.focus({ preventScroll: true });
    returnFocus = null;
  }

  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && openItem !== null) {
      event.preventDefault();
      close();
    }
  });

  /** Part of the parent (px) the sheet covers when open: its right side on desktop, its bottom on mobile. */
  function inset() {
    // Layout sizes and offsets, unaffected by the slide-in transform.
    const margin = (side: 'right' | 'bottom') => Number.parseFloat(getComputedStyle(el)[side]) || 0;
    return isNarrowScreen()
      ? { right: 0, bottom: el.offsetHeight + margin('bottom') }
      : { right: el.offsetWidth + margin('right'), bottom: 0 };
  }

  return {
    open,
    close,
    inset,
    /** Id of the item whose sheet is open, or null. */
    current: () => openItem,
  };
}
