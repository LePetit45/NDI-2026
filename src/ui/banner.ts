// Room announcement (spec V5): large centred title, letter by letter, when the visitor enters a new room,
// and a farewell when the visitor comes back to the hall after seeing every room (see route.ts).
// It never blocks the visit: it goes away by itself, or at the visitor's first gesture.

import { gsap } from 'gsap';
import './banner.css';
import type { Room } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import type { Step } from './route.ts';

/** How long a room announcement stays once written (s). */
const HOLD = 2.5;
/** The farewell stays longer: it is the conclusion of the visit (s). */
const FAREWELL_HOLD = 5;

type Message = { kicker: string; title: string; tagline: string; color: string; hold: number };

export type Banner = {
  /** Announces the room the visitor has just entered ("Salle 2 sur 6"; in the hall, "Bienvenue" or "Retour au hall"). */
  announce(step: Step): void;
  /** Ends the visit, back in `hall` after the whole loop. */
  farewell(hall: Room): void;
};

export function createBanner(parent: HTMLElement): Banner {
  const banner = document.createElement('div');
  banner.className = 'room-banner';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <p class="room-banner__kicker"></p>
    <p class="room-banner__title"></p>
    <span class="room-banner__rule" aria-hidden="true"></span>
    <p class="room-banner__tagline"></p>`;
  parent.appendChild(banner);
  gsap.set(banner, { autoAlpha: 0 });

  const kicker = banner.querySelector<HTMLElement>('.room-banner__kicker')!;
  const title = banner.querySelector<HTMLElement>('.room-banner__title')!;
  const rule = banner.querySelector<HTMLElement>('.room-banner__rule')!;
  const tagline = banner.querySelector<HTMLElement>('.room-banner__tagline')!;

  let timeline: gsap.core.Timeline | null = null;

  /** Fades the announcement out early, at the visitor's first gesture. */
  const dismiss = () => {
    stopListening();
    if (!timeline) return;
    timeline.kill();
    timeline = gsap.timeline().to(banner, { autoAlpha: 0, duration: 0.25, ease: 'power1.out' });
  };
  const gestures = ['pointerdown', 'wheel', 'keydown'] as const;
  const stopListening = () => gestures.forEach((g) => window.removeEventListener(g, dismiss, true));

  function announce({ room, number, total, remaining }: Step) {
    const back = remaining !== undefined;
    show({
      kicker: number !== undefined ? `Salle ${number} sur ${total}` : back ? 'Retour au hall' : 'Bienvenue',
      title: room.name,
      tagline: back ? `Il vous reste ${remaining} salle${remaining > 1 ? 's' : ''} à découvrir.` : room.tagline,
      color: room.color,
      hold: HOLD,
    });
  }

  function farewell(hall: Room) {
    show({
      kicker: 'Fin de la visite',
      title: 'Retour en 2026',
      tagline: "C'est ainsi que votre visite se termine. Les vingt prochaines années, c'est à vous de les écrire.",
      color: hall.color,
      hold: FAREWELL_HOLD,
    });
  }

  function show(message: Message) {
    kicker.textContent = message.kicker;
    title.setAttribute('aria-label', message.title);
    title.replaceChildren(
      ...[...message.title].map((ch) => {
        const span = document.createElement('span');
        span.setAttribute('aria-hidden', 'true');
        span.textContent = ch === ' ' ? ' ' : ch;
        return span;
      }),
    );
    tagline.textContent = message.tagline;
    banner.style.setProperty('--c', message.color);

    timeline?.kill();
    stopListening();
    // An interrupted announcement may have left inline styles: start from the CSS values.
    gsap.set([kicker, rule, tagline], { clearProps: 'all' });
    const letters = title.children;
    const reduced = prefersReducedMotion();
    timeline = gsap.timeline({ onComplete: () => ((timeline = null), stopListening()) }).set(banner, { autoAlpha: 1, y: 0 });
    if (reduced) {
      timeline.set([kicker, letters, rule, tagline], { clearProps: 'all' });
    } else {
      timeline
        .from(kicker, { autoAlpha: 0, y: 8, duration: 0.4, ease: 'power2.out' })
        .from(letters, { autoAlpha: 0, yPercent: 60, duration: 0.5, stagger: 0.035, ease: 'power3.out' }, 0.1)
        .from(rule, { scaleX: 0, duration: 0.6, ease: 'power2.inOut' }, '-=0.3')
        .from(tagline, { autoAlpha: 0, y: 8, duration: 0.5, ease: 'power2.out' }, '-=0.4');
    }
    timeline.to(banner, { autoAlpha: 0, y: reduced ? 0 : -12, duration: 0.6, ease: 'power2.in' }, `+=${message.hold}`);

    // Listen once the move that brought the visitor here is over, so that its own gestures don't count.
    requestAnimationFrame(() => gestures.forEach((g) => window.addEventListener(g, dismiss, { capture: true, once: true })));
  }

  return { announce, farewell };
}
