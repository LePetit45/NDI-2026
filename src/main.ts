import './style.css';

// Point d'entrée de l'application.
// Un exemple complet de visite (viewer 360°, transitions, fiches, plan) est sur la branche `poc`.

const app = document.querySelector<HTMLDivElement>('#app')!;
app.textContent = 'Musée des Réussites de l’Humanité (2006-2046) : en construction';
