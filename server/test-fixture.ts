// Small museum used by the server tests, independent of the real museum data.

import { createMuseum } from '../src/data/museum.ts';

const item = (id: string, title: string, year: number, extra: Record<string, string> = {}) => ({
  id,
  title,
  year,
  authors: extra.authors ?? 'Équipe de test',
  summary: extra.summary ?? `Résumé de ${title}.`,
  anecdote: 'Anecdote de test.',
  source: year <= 2026 ? 'reel' : 'fiction',
});

export const testMuseum = () =>
  createMuseum({
    meta: { title: 'Musée de test', subtitle: '2006 — 2046', startNode: 'hall' },
    rooms: [
      { id: 'hall', kind: 'hall', name: 'Hall', tagline: 'Accueil', color: '#b8ad96', entryNode: 'hall' },
      { id: 'energie', kind: 'theme', name: 'Énergie', tagline: 'Allumer le monde', color: '#d39b2a', entryNode: 'energie-entree' },
      { id: 'espace', kind: 'theme', name: 'Espace', tagline: 'Au-delà du ciel', color: '#3f6f9f', entryNode: 'espace-entree' },
    ],
    nodes: [
      {
        id: 'hall', room: 'hall', name: 'Centre du hall', panorama: null, plan: { x: 50, y: 50 }, links: [{ to: 'energie-entree' }, { to: 'espace-entree' }],
        slotMachine: { yaw: 56, pitch: -2 },
      },
      {
        id: 'energie-entree', room: 'energie', name: 'Entrée Énergie', panorama: null, plan: { x: 30, y: 50 },
        links: [{ to: 'hall' }, { to: 'energie-fond' }],
        markers: [{ item: 'perovskite', yaw: -54, pitch: 4 }],
      },
      {
        id: 'energie-fond', room: 'energie', name: 'Galerie de la fusion', panorama: null, plan: { x: 10, y: 50 },
        links: [{ to: 'energie-entree' }],
        markers: [{ item: 'fusion', yaw: 0, pitch: 0 }, { item: 'batterie', yaw: 90, pitch: 0 }],
      },
      {
        id: 'espace-entree', room: 'espace', name: 'Entrée Espace', panorama: null, plan: { x: 70, y: 50 },
        links: [{ to: 'hall' }],
        markers: [{ item: 'ingenuity', yaw: 120, pitch: 2 }],
      },
    ],
    items: [
      item('perovskite', 'Cellule solaire pérovskite', 2009, { authors: 'Tsutomu Miyasaka' }),
      item('fusion', 'Ignition de la fusion', 2022),
      item('batterie', 'Batterie de quartier au sodium', 2031),
      item('ingenuity', "Ingenuity, l'hélicoptère martien", 2021, { summary: 'Premier vol motorisé sur Mars.' }),
    ],
  });
