// Welcome screen (spec V1): the first panorama, blurred and still, behind the title and an "Entrer" button.
// The button is enabled once the panorama is loaded; entering clears the blur while the camera steps forward.

import { gsap } from 'gsap';
import './welcome.css';
import type { Museum } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import type { Tour } from '../viewer/tour.ts';

/** How far back the camera starts, in zoom levels (0-100), to step forward when entering. */
const STEP_BACK = 12;
/** Blur of the panorama behind the welcome screen (px). */
const BLUR = 18;

export type Welcome = { entered: Promise<void> };

export function showWelcome(parent: HTMLElement, museum: Museum, tour: Tour): Welcome {
  const { title, subtitle } = museum.meta;
  const screen = document.createElement('section');
  screen.className = 'welcome';
  screen.setAttribute('aria-labelledby', 'welcome-title');
  screen.innerHTML = `
    <div class="welcome__inner">
      <p class="welcome__kicker">Nous sommes en 2026.</p>
      <h1 class="welcome__title" id="welcome-title"></h1>
      <p class="welcome__years"></p>
      <p class="welcome__text">Entrez dans quarante ans d'inventions, de découvertes et d'exploits, des plus réels aux plus audacieux.</p>
      <button class="welcome__enter" type="button" disabled>Chargement…</button>
    </div>
    <p class="welcome__legal">
      Sans cookie ni traceur ·
      <a href="/mentions-legales">Mentions légales</a> · <a href="/confidentialite">Confidentialité</a> · <a href="/stats">Statistiques</a>
    </p>`;
  screen.querySelector('.welcome__title')!.textContent = title;
  screen.querySelector('.welcome__years')!.textContent = subtitle;
  parent.appendChild(screen);

  const button = screen.querySelector<HTMLButtonElement>('.welcome__enter')!;
  const inner = screen.querySelector<HTMLElement>('.welcome__inner')!;
  const { viewer, baseZoom } = tour;
  const reduced = prefersReducedMotion();

  // The panorama stays still behind the screen: no keyboard moves, camera slightly back.
  viewer.stopKeyboardControl();
  if (!reduced) viewer.zoom(Math.max(0, baseZoom - STEP_BACK));
  gsap.set(screen, { '--blur': `${BLUR}px` });

  const ready = () => {
    button.disabled = false;
    button.textContent = 'Entrer';
    button.focus();
  };
  if (viewer.state.ready) ready();
  else viewer.addEventListener('ready', ready, { once: true });

  const entered = new Promise<void>((resolve) => {
    button.addEventListener(
      'click',
      () => {
        button.disabled = true;
        const zoom = { level: viewer.getZoomLevel() };
        const tl = gsap.timeline({
          onComplete: () => {
            screen.remove();
            viewer.startKeyboardControl();
            resolve();
          },
        });
        if (reduced) {
          tl.to(screen, { autoAlpha: 0, duration: 0.3 });
          return;
        }
        tl.to(inner, { autoAlpha: 0, y: -12, duration: 0.4, ease: 'power2.in' }, 0)
          .to(screen.querySelector('.welcome__legal'), { autoAlpha: 0, duration: 0.3 }, 0)
          .to(screen, { '--blur': '0px', '--veil': 0, duration: 1.1, ease: 'power2.out' }, 0.2)
          .to(zoom, { level: baseZoom, duration: 1.2, ease: 'power3.out', onUpdate: () => viewer.zoom(zoom.level) }, 0.2)
          .set(screen, { autoAlpha: 0 });
      },
      { once: true },
    );
  });

  return { entered };
}
