// Museum plan (spec V8): every room and position, drawn from the `plan` coordinates of the data.
// On desktop it stays on screen as a minimap on the right; on mobile a round button opens it as a dialog.
// Positions already visited are filled in white (remembered in the browser), the current one pulses;
// clicking a position jumps to it.

import type { Museum, MuseumNode, Room } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './plan.css';

export type Plan = ReturnType<typeof createPlan>;

export type PlanOptions = {
  museum: Museum;
  /** The visitor picked a position on the plan (the dialog, if open, is already closing). */
  onSelect: (nodeId: string) => void;
};

/** Visited positions, kept in the browser until its site data is cleared. */
const VISITED_KEY = 'ndi-2026:visited-nodes';

/** Room labels sit outside the ring of rooms: distance from the centre, as a multiple of the room's own. */
const LABEL_SPREAD = 1.42;
/** Rooms on the sides of the plan: their name sits beside their positions, this far from the outermost one. */
const SIDE_LABEL_GAP = 4.5;
/** Centre of the plan; the drawing area is symmetric around it, so that the caption centred below is too. */
const CENTRE = { x: 50, y: 50 };

export function createPlan(parent: HTMLElement, { museum, onSelect }: PlanOptions) {
  const map = (label: string) =>
    `<svg class="plan__map" viewBox="-12 -2 124 104" role="group" aria-label="${label}">${drawPlan(museum)}</svg>
     <p class="plan__caption" aria-live="polite"></p>`;

  // Desktop: always on screen, shown and hidden by CSS.
  const minimap = document.createElement('aside');
  minimap.className = 'minimap';
  minimap.setAttribute('aria-label', 'Plan du musée');
  minimap.innerHTML = map('Salles et positions');
  parent.appendChild(minimap);

  // Mobile: dialog opened by a round button at the bottom left (hidden on desktop by CSS).
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'plan-button';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-label', 'Plan du musée');
  button.innerHTML = `<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Zm0 2.2 6 2v11.6l-6-2V6.2Z" /></svg>`;
  button.addEventListener('click', () => open());
  parent.appendChild(button);

  const dialog = document.createElement('dialog');
  dialog.className = 'plan';
  dialog.setAttribute('aria-labelledby', 'plan-title');
  dialog.innerHTML = `
    <div class="plan__card">
      <header class="plan__header">
        <h2 id="plan-title" class="plan__title">Plan du musée</h2>
        <button type="button" class="plan__close" aria-label="Fermer le plan">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>
      ${map('Salles et positions')}
    </div>`;
  parent.appendChild(dialog);

  const card = dialog.querySelector<HTMLElement>('.plan__card')!;
  const views = [minimap, dialog].map((root) => ({
    caption: root.querySelector<HTMLElement>('.plan__caption')!,
    spots: [...root.querySelectorAll<SVGGElement>('.plan__node')],
  }));
  let current: string | null = null;
  const visited = loadVisited(museum);

  /** Caption under a map: the name of the hovered or focused position, nothing otherwise. */
  function showCaption(caption: HTMLElement, nodeId: string | null) {
    const node = nodeId ? museum.getNode(nodeId) : undefined;
    caption.textContent = node ? `${museum.getRoom(node.room)!.name} · ${node.name}` : '';
  }

  function select(nodeId: string) {
    close();
    if (nodeId !== current) onSelect(nodeId);
  }

  for (const { caption, spots } of views)
    for (const spot of spots) {
      const id = spot.dataset.node!;
      spot.addEventListener('click', () => select(id));
      spot.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select(id);
        }
      });
      spot.addEventListener('pointerenter', () => showCaption(caption, id));
      // Keyboard focus only: opening the dialog focuses the current position, which must not name it.
      spot.addEventListener('focus', () => spot.matches(':focus-visible') && showCaption(caption, id));
      spot.addEventListener('pointerleave', () => showCaption(caption, null));
      spot.addEventListener('blur', () => showCaption(caption, null));
    }

  dialog.querySelector('.plan__close')!.addEventListener('click', () => close());
  // A click on the backdrop (the dialog itself, around the card) closes the plan.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) close();
  });
  // `Escape` closes the dialog natively; keep it from also closing the exhibit sheet underneath.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') event.stopPropagation();
  });

  /** Opens the plan dialog (mobile). */
  function open() {
    if (dialog.open) return;
    dialog.showModal();
    // Focus the current position, so that the keyboard starts from where the visitor stands.
    views[1]!.spots.find((s) => s.dataset.node === current)?.focus({ preventScroll: true });
    if (!prefersReducedMotion()) {
      dialog.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: 'ease-out' });
      card.animate(
        [
          { opacity: 0, transform: 'translateY(16px) scale(0.97)' },
          { opacity: 1, transform: 'none' },
        ],
        { duration: 380, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' },
      );
    }
  }

  function close() {
    if (dialog.open) dialog.close();
  }

  /** Highlights the position where the visitor stands, and marks it as visited. */
  function setCurrent(nodeId: string) {
    current = nodeId;
    visited.add(nodeId);
    saveVisited(visited);
    for (const { spots } of views)
      for (const spot of spots) {
        const id = spot.dataset.node!;
        const here = id === nodeId;
        spot.classList.toggle('plan__node--current', here);
        spot.classList.toggle('plan__node--visited', visited.has(id));
        if (here) spot.setAttribute('aria-current', 'location');
        else spot.removeAttribute('aria-current');
      }
  }

  /** Screen area of the minimap, while it is on screen (desktop). */
  function minimapArea(): DOMRect | undefined {
    const box = minimap.querySelector('.plan__map')!.getBoundingClientRect();
    return box.width > 0 ? box : undefined;
  }

  return { open, close, setCurrent, minimapArea, isOpen: () => dialog.open };
}

/** SVG content of the plan: room areas, passages, room names, then the clickable positions on top. */
function drawPlan(museum: Museum): string {
  const nodesOf = (room: Room) => museum.nodesIn(room.id);
  const colorOf = (node: MuseumNode) => museum.getRoom(node.room)!.color;

  // A room is a soft capsule through its positions (a disc for a single position).
  const areas = museum.rooms
    .map((room) => {
      const nodes = nodesOf(room);
      const style = `style="--c:${room.color}"`;
      if (nodes.length === 1) {
        const { x, y } = nodes[0]!.plan;
        return `<circle class="plan__area" ${style} cx="${x}" cy="${y}" r="${room.kind === 'hall' ? 9 : 5}" />`;
      }
      const points = nodes.map((n) => `${n.plan.x},${n.plan.y}`).join(' ');
      return `<polyline class="plan__area plan__area--stroke" ${style} points="${points}" />`;
    })
    .join('');

  // Each link once, whichever way it is listed: inside a room in its colour, between rooms as a dashed door.
  const drawn = new Set<string>();
  const passages = museum.nodes
    .flatMap((node) =>
      node.links.map((link) => {
        const key = [node.id, link.to].sort((a, b) => a.localeCompare(b)).join('|');
        const target = museum.getNode(link.to);
        if (!target || drawn.has(key)) return '';
        drawn.add(key);
        const inside = target.room === node.room;
        return `<line class="plan__passage${inside ? '' : ' plan__passage--door'}" style="--c:${colorOf(node)}" x1="${node.plan.x}" y1="${node.plan.y}" x2="${target.plan.x}" y2="${target.plan.y}" />`;
      }),
    )
    .join('');

  // Room names, pushed outwards from the centre of the plan; the hall's sits under its position.
  // On the left and right sides, a centred name would cover the positions: it is aligned beside them instead.
  const labels = museum.rooms
    .map((room) => {
      const nodes = nodesOf(room);
      const cx = nodes.reduce((sum, n) => sum + n.plan.x, 0) / nodes.length;
      const cy = nodes.reduce((sum, n) => sum + n.plan.y, 0) / nodes.length;
      const text = (x: number, y: number, anchor = 'middle') =>
        `<text class="plan__label" style="--c:${room.color};text-anchor:${anchor}" x="${round(x)}" y="${round(y)}">${escapeXml(room.name)}</text>`;
      const distance = Math.hypot(cx - CENTRE.x, cy - CENTRE.y);
      if (distance < 5) return text(cx, cy + 6.5);
      const side = (cx - CENTRE.x) / distance;
      if (side < -0.8) return text(Math.min(...nodes.map((n) => n.plan.x)) - SIDE_LABEL_GAP, cy, 'end');
      if (side > 0.8) return text(Math.max(...nodes.map((n) => n.plan.x)) + SIDE_LABEL_GAP, cy, 'start');
      return text(CENTRE.x + (cx - CENTRE.x) * LABEL_SPREAD, CENTRE.y + (cy - CENTRE.y) * LABEL_SPREAD);
    })
    .join('');

  const spots = museum.nodes
    .map((node) => {
      const room = museum.getRoom(node.room)!;
      const label = escapeXml(`${room.name}, ${node.name}`);
      return `<g class="plan__node" data-node="${node.id}" style="--c:${room.color}" tabindex="0" role="button" aria-label="${label}">
          <circle class="plan__hit" cx="${node.plan.x}" cy="${node.plan.y}" r="4.5" />
          <circle class="plan__halo" cx="${node.plan.x}" cy="${node.plan.y}" r="2" />
          <circle class="plan__dot" cx="${node.plan.x}" cy="${node.plan.y}" r="2" />
        </g>`;
    })
    .join('');

  return `<g aria-hidden="true">${areas}${passages}${labels}</g>${spots}`;
}

/** Visited positions saved in the browser, restricted to those that still exist. Empty if storage is unavailable. */
function loadVisited(museum: Museum): Set<string> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(VISITED_KEY) ?? '[]');
    return new Set(Array.isArray(saved) ? saved.filter((id): id is string => typeof id === 'string' && !!museum.getNode(id)) : []);
  } catch {
    return new Set();
  }
}

function saveVisited(visited: Set<string>) {
  try {
    localStorage.setItem(VISITED_KEY, JSON.stringify([...visited]));
  } catch {
    // Storage full or disabled (private browsing): the plan still works for this page.
  }
}

const round = (n: number) => Math.round(n * 10) / 10;

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
