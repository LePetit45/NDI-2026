import './style.css';
import { museum } from './data/index.ts';

// Point d'entrée de l'application.
// Un exemple complet de visite (viewer 360°, transitions, fiches, plan) est sur la branche `poc`.

const app = document.querySelector<HTMLDivElement>('#app')!;
app.textContent = `${museum.meta.title} (${museum.meta.subtitle}) : en construction`;
