// Museum plan (spec V8): every room and position, drawn from the `plan` coordinates of the data.
// On desktop it stays on screen as a minimap on the right; on mobile it opens as a dialog.
// The current position is highlighted; clicking a position jumps to it.

import type { Museum, MuseumNode, Room } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './plan.css';

export type Plan = ReturnType<typeof createPlan>;

export type PlanOptions = {
  museum: Museum;
  /** The visitor picked a position on the plan (the dialog, if open, is already closing). */
  onSelect: (nodeId: string) => void;
};

/** Room labels sit outside the ring of rooms: distance from the centre, as a multiple of the room's own. */
const LABEL_SPREAD = 1.42;
const CENTRE = { x: 50, y: 50 };

export function createPlan(parent: HTMLElement, { museum, onSelect }: PlanOptions) {
  const map = (label: string) =>
    `<svg class="plan__map" viewBox="-6 -2 112 104" role="group" aria-label="${label}">${drawPlan(museum)}</svg>
     <p class="plan__caption" aria-live="polite"></p>`;

  // Desktop: always on screen, shown and hidden by CSS.
  const minimap = document.createElement('aside');
  minimap.className = 'minimap';
  minimap.setAttribute('aria-label', 'Plan du musée');
  minimap.innerHTML = map('Salles et positions');
  parent.appendChild(minimap);

  // Mobile: dialog opened by the plan button of the menu.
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

  const describe = (node: MuseumNode) => `${museum.getRoom(node.room)!.name} · ${node.name}`;

  /** Caption under a map: the hovered or focused position, else where the visitor stands. */
  function showCaption(caption: HTMLElement, nodeId: string | null) {
    const node = nodeId ? museum.getNode(nodeId) : undefined;
    if (!node) {
      caption.textContent = '';
      return;
    }
    caption.textContent = nodeId === current ? `Vous êtes ici : ${describe(node)}` : describe(node);
    caption.style.setProperty('--c', museum.getRoom(node.room)!.color);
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
      spot.addEventListener('focus', () => showCaption(caption, id));
      spot.addEventListener('pointerleave', () => showCaption(caption, current));
      spot.addEventListener('blur', () => showCaption(caption, current));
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

  /** Highlights the position where the visitor stands. */
  function setCurrent(nodeId: string) {
    current = nodeId;
    for (const { caption, spots } of views) {
      for (const spot of spots) {
        const here = spot.dataset.node === nodeId;
        spot.classList.toggle('plan__node--current', here);
        if (here) spot.setAttribute('aria-current', 'location');
        else spot.removeAttribute('aria-current');
      }
      showCaption(caption, nodeId);
    }
  }

  return { open, close, setCurrent, isOpen: () => dialog.open };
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
  const labels = museum.rooms
    .map((room) => {
      const nodes = nodesOf(room);
      const cx = nodes.reduce((sum, n) => sum + n.plan.x, 0) / nodes.length;
      const cy = nodes.reduce((sum, n) => sum + n.plan.y, 0) / nodes.length;
      const spread = Math.hypot(cx - CENTRE.x, cy - CENTRE.y) < 5 ? 0 : LABEL_SPREAD;
      const x = spread ? CENTRE.x + (cx - CENTRE.x) * spread : cx;
      const y = spread ? CENTRE.y + (cy - CENTRE.y) * spread : cy + 6.5;
      return `<text class="plan__label" style="--c:${room.color}" x="${round(x)}" y="${round(y)}">${escapeXml(room.name)}</text>`;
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

const round = (n: number) => Math.round(n * 10) / 10;

function escapeXml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}
