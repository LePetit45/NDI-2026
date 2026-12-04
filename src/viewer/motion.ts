// Motion preferences shared by the viewer animations.

export const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export const isNarrowScreen = () => window.matchMedia('(max-width: 720px)').matches;

/** Degrees (museum data) to radians (Photo Sphere Viewer). */
export const rad = (deg: number) => (deg * Math.PI) / 180;
