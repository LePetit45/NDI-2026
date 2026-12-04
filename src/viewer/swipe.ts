// Horizontal swipe speed on portrait screens.
// Photo Sphere Viewer turns the view by as much as the finger travels: a swipe across the whole width
// turns it by the horizontal field of view. On a phone held upright that field is narrow (about 40°),
// so turning around takes many swipes, while looking up and down feels right. Here the yaw part of
// each drag is scaled by the screen's height / width, so that a swipe across the width turns the view
// about as far as a swipe down its height tilts it. Pitch and landscape screens are left as they are.

import type { Viewer } from '@photo-sphere-viewer/core';

/** Upper bound of the boost, for very tall and narrow windows. */
const MAX_BOOST = 2.5;

/** The part of Photo Sphere Viewer's (untyped, internal) events handler used here: pinned with three. */
type EventsHandler = {
  data: { moveDelta: { yaw: number } };
  __doMove(clientX: number, clientY: number): void;
};

export function boostPortraitSwipe(viewer: Viewer): void {
  const handler = (viewer as unknown as { eventsHandler?: EventsHandler }).eventsHandler;
  if (typeof handler?.__doMove !== 'function') return; // Internals changed: keep the default speed.
  const doMove = handler.__doMove.bind(handler);
  handler.__doMove = (clientX, clientY) => {
    const before = handler.data.moveDelta.yaw;
    doMove(clientX, clientY);
    const { width, height } = viewer.state.size;
    const boost = Math.min(MAX_BOOST, Math.max(1, height / width));
    handler.data.moveDelta.yaw = before + (handler.data.moveDelta.yaw - before) * boost;
  };
}
