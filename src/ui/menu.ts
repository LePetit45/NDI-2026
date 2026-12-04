// Navigation bar at the bottom of the screen: the plan button (spec V8) and the room menu (spec V9).
// A room button takes the visitor to the room's entry position; the room they are in is highlighted.

import type { Museum } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './menu.css';

export type Menu = ReturnType<typeof createMenu>;

export type MenuOptions = {
  museum: Museum;
  /** The visitor picked a room. */
  onRoom: (roomId: string) => void;
  /** The visitor asked for the plan. */
  onPlan: () => void;
};

export function createMenu(parent: HTMLElement, { museum, onRoom, onPlan }: MenuOptions) {
  const el = document.createElement('nav');
  el.className = 'menu';
  el.setAttribute('aria-label', 'Salles du musée');
  el.innerHTML = `
    <button type="button" class="menu__plan" aria-haspopup="dialog">
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 2.2 6 2v11.6l-6-2V6.2Z" /></svg>
      <span>Plan</span>
    </button>
    <ul class="menu__rooms"></ul>`;

  const list = el.querySelector<HTMLUListElement>('.menu__rooms')!;
  const buttons = museum.rooms.map((room) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'menu__room';
    button.dataset.room = room.id;
    button.style.setProperty('--c', room.color);
    button.innerHTML = `<span class="menu__dot" aria-hidden="true"></span>`;
    button.append(room.name);
    button.addEventListener('click', () => onRoom(room.id));
    const item = document.createElement('li');
    item.append(button);
    list.append(item);
    return button;
  });

  el.querySelector('.menu__plan')!.addEventListener('click', () => onPlan());
  parent.appendChild(el);

  let current: string | null = null;

  /** Highlights the room the visitor is in, and scrolls it into view when the list overflows (mobile). */
  function setCurrentRoom(roomId: string) {
    if (roomId === current) return;
    current = roomId;
    for (const button of buttons) {
      const here = button.dataset.room === roomId;
      button.classList.toggle('menu__room--current', here);
      if (here) {
        button.setAttribute('aria-current', 'location');
        // Scroll the list only: scrollIntoView() could also move the page.
        const left = button.offsetLeft - (list.clientWidth - button.offsetWidth) / 2;
        list.scrollTo({ left, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
      } else button.removeAttribute('aria-current');
    }
  }

  return { setCurrentRoom };
}
