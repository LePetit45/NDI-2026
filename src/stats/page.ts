// Public statistics page (/stats): the anonymous audience counters, refreshed every few seconds.

import './page.css';

type Summary = {
  since: string;
  today: string;
  retentionMonths: number;
  totals: { visits: number; views: number };
  days: { date: string; visits: number; views: number }[];
  nodes: Record<string, number>;
  recent: { at: string; node: string }[];
  positions: Record<string, { room: string; name: string }>;
};

const REFRESH_MS = 10_000;
/** Days shown in the table. */
const DAYS_SHOWN = 31;

const $ = <T extends Element>(selector: string) => document.querySelector<T>(selector)!;
const status = $<HTMLElement>('.stats__status');
const content = $<HTMLElement>('.stats__content');

const number = new Intl.NumberFormat('fr-FR');
const longDate = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
/** YYYY-MM-DD → « jeu. 4 décembre 2026 ». */
const day = (date: string) => longDate.format(new Date(`${date}T12:00:00Z`));

function el(tag: string, text: string | number, className?: string): HTMLElement {
  const node = document.createElement(tag);
  node.textContent = typeof text === 'number' ? number.format(text) : text;
  if (className) node.className = className;
  return node;
}

function row(...cells: (string | number)[]): HTMLTableRowElement {
  const tr = document.createElement('tr');
  cells.forEach((cell, i) => tr.append(el(i === 0 ? 'th' : 'td', cell)));
  tr.firstElementChild!.setAttribute('scope', 'row');
  return tr;
}

function render(s: Summary) {
  const label = (id: string) => s.positions[id] ?? { room: '—', name: id };
  const today = s.days.find((d) => d.date === s.today) ?? { visits: 0, views: 0 };

  const cards: [number, string][] = [
    [today.visits, "Visites aujourd'hui"],
    [today.views, "Pages vues aujourd'hui"],
    [s.totals.visits, `Visites depuis le ${day(s.since)}`],
    [s.totals.views, `Pages vues depuis le ${day(s.since)}`],
  ];
  $('.stats__cards').replaceChildren(
    ...cards.map(([value, text]) => {
      const card = el('div', '', 'stats__card');
      card.append(el('strong', value), el('span', text));
      return card;
    }),
  );

  const recent = $('.stats__recent');
  recent.replaceChildren(
    ...s.recent.map(({ at, node }) => {
      const li = document.createElement('li');
      const { room, name } = label(node);
      li.append(el('time', at.slice(11)), el('span', `${day(at.slice(0, 10))} · ${room} · ${name}`));
      li.firstElementChild!.setAttribute('datetime', at.replace(' ', 'T'));
      return li;
    }),
  );
  if (!s.recent.length) recent.append(el('li', 'Aucune page vue pour le moment.', 'stats__empty'));

  $('.stats__days tbody').replaceChildren(...s.days.slice(0, DAYS_SHOWN).map((d) => row(day(d.date), d.visits, d.views)));
  $('.stats__nodes tbody').replaceChildren(
    ...Object.entries(s.nodes)
      .sort(([, a], [, b]) => b - a)
      .map(([id, views]) => row(label(id).room, label(id).name, views)),
  );

  status.textContent = `Mis à jour à ${new Date().toLocaleTimeString('fr-FR')}. Actualisation automatique toutes les ${REFRESH_MS / 1000} s.`;
  content.hidden = false;
}

async function refresh() {
  try {
    const res = await fetch('/api/stats', { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    render((await res.json()) as Summary);
  } catch {
    status.textContent = 'Statistiques momentanément indisponibles. Nouvel essai dans quelques secondes.';
  }
}

void refresh();
setInterval(() => void refresh(), REFRESH_MS);
