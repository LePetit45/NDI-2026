// "Walking" transition between two panoramas, in the manner of Street View:
// while Photo Sphere Viewer cross-fades the two panoramas, the old sphere slides behind the camera
// and the new one, placed ahead, comes to the camera. Seen from the centre, the room in front grows
// and the side walls stream past: the visitor moves forward instead of zooming.

import type { Viewer } from '@photo-sphere-viewer/core';
import { gsap } from 'gsap';

/** The parts of three.js vectors and objects used here (three ships no typings in this project). */
type Vec3 = {
  set(x: number, y: number, z: number): Vec3;
  copy(v: Vec3): Vec3;
  setY(y: number): Vec3;
  normalize(): Vec3;
  multiplyScalar(n: number): Vec3;
  lengthSq(): number;
};
type Object3D = { type: string; position: Vec3 };

/** Photo Sphere Viewer internals used here (private in its typings, stable at runtime). */
type RendererInternals = {
  scene: { children: Object3D[] };
  meshContainer: Object3D;
};

/** Radius of the Photo Sphere Viewer sphere. The move is a fraction of it. */
const SPHERE_RADIUS = 10;

export function createWalk(viewer: Viewer) {
  const renderer = viewer.renderer as unknown as RendererInternals;

  /**
   * Arms the forward move for the next panorama change: it starts when the new panorama is loaded,
   * together with the cross-fade, and lasts `durationMs` (same value as the fade's `speed`).
   * `distance` is the length of the move, as a fraction of the sphere radius (0 = plain cross-fade).
   * Returns a function that disarms it if the change was cancelled before the panorama loaded.
   */
  function arm(durationMs: number, distance: number): () => void {
    // Walk horizontally, in the direction the camera is looking.
    const { yaw } = viewer.getPosition();
    const direction = (viewer.dataHelper.sphericalCoordsToVector3({ yaw, pitch: 0 }) as unknown as Vec3).setY(0);
    if (direction.lengthSq() === 0 || distance <= 0) return () => {};
    direction.normalize().multiplyScalar(distance * SPHERE_RADIUS);

    const onLoaded = () => {
      // The new panorama's group is added to the scene right after this event.
      const before = new Set(renderer.scene.children);
      let incoming: Object3D | undefined;
      const progress = { t: 0 };
      const tween = gsap.to(progress, {
        t: 1,
        duration: durationMs / 1000,
        ease: 'power2.inOut',
        onUpdate: () => {
          incoming ??= renderer.scene.children.find((o) => !before.has(o) && o.type === 'Group');
          renderer.meshContainer.position.copy(direction).multiplyScalar(-progress.t);
          incoming?.position.copy(direction).multiplyScalar(1 - progress.t);
          viewer.needsUpdate();
        },
      });
      viewer.addEventListener(
        'transition-done',
        () => {
          // Photo Sphere Viewer has moved the new panorama into its container: put it back at the centre.
          tween.kill();
          renderer.meshContainer.position.set(0, 0, 0);
          viewer.needsUpdate();
        },
        { once: true },
      );
    };
    viewer.addEventListener('panorama-loaded', onLoaded, { once: true });
    return () => viewer.removeEventListener('panorama-loaded', onLoaded);
  }

  return { arm };
}
