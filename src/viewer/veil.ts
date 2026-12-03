// Full-screen veil laid over the panorama while the visitor changes position:
// blur + a halo in the colour of the destination room. It hides the panorama swap
// and gives the feeling of walking through the door.

import type { Viewer } from '@photo-sphere-viewer/core';
import { gsap } from 'gsap';
import { prefersReducedMotion } from './motion.ts';

export type Veil = ReturnType<typeof createVeil>;

export function createVeil(parent: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'veil';
  el.setAttribute('aria-hidden', 'true');
  parent.appendChild(el);
  gsap.set(el, { autoAlpha: 0 });

  return {
    /** While turning towards a door: the veil rises during the second half of the move. */
    cover(color: string, durationMs: number) {
      el.style.setProperty('--veil-color', color);
      const d = durationMs / 1000;
      gsap.killTweensOf(el);
      gsap.fromTo(
        el,
        { autoAlpha: 0, '--veil-blur': '0px', scale: 1.15 },
        { autoAlpha: 1, '--veil-blur': '18px', scale: 1, duration: d * 0.55, delay: d * 0.45, ease: 'power2.in' },
      );
    },

    /** Before a direct jump (plan, room menu, deep link, live control): quick veil. */
    coverNow(color: string): Promise<void> {
      el.style.setProperty('--veil-color', color);
      gsap.killTweensOf(el);
      return new Promise((resolve) => {
        gsap.fromTo(
          el,
          { autoAlpha: 0, '--veil-blur': '0px', scale: 1 },
          {
            autoAlpha: 1,
            '--veil-blur': '18px',
            duration: prefersReducedMotion() ? 0.15 : 0.45,
            ease: 'power2.inOut',
            onComplete: resolve,
          },
        );
      });
    },

    /** On arrival: the camera steps back to the target zoom and the veil lifts. */
    reveal(viewer: Viewer, targetZoom: number): Promise<void> {
      const reduced = prefersReducedMotion();
      const cam = { zoom: viewer.getZoomLevel() };
      return new Promise((resolve) => {
        const tl = gsap.timeline({ onComplete: resolve });
        tl.to(el, { autoAlpha: 0, '--veil-blur': '0px', duration: reduced ? 0.2 : 0.7, ease: 'power2.out' }, 0);
        if (!reduced && cam.zoom !== targetZoom)
          tl.to(cam, { zoom: targetZoom, duration: 1.1, ease: 'power3.out', onUpdate: () => viewer.zoom(cam.zoom) }, 0);
      });
    },
  };
}
