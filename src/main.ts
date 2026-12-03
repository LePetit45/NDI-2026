import './style.css';
import { museum } from './data/index.ts';
import { createTour } from './viewer/tour.ts';

// Entry point: the 360° tour fed by the museum data.
// Panels (sheet, plan, room menu, welcome screen) come next; see the `poc` branch for a full example.

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `<div class="stage"><div id="viewer" class="viewer"></div></div>`;

/** Node id from the URL (`/#energie-entree`), if it exists (spec V10). */
const nodeFromHash = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  return museum.getNode(id) ? id : undefined;
};

const tour = createTour(app.querySelector<HTMLElement>('#viewer')!, {
  museum,
  startNode: nodeFromHash() ?? museum.meta.startNode,
  onNodeChanged(node) {
    history.replaceState(null, '', `#${node.id}`);
  },
});

window.addEventListener('hashchange', () => {
  const id = nodeFromHash();
  if (id) void tour.goTo(id);
});

// In development, `tour.view()` in the console gives the view direction in degrees, to place links and markers.
if (import.meta.env.DEV) Object.assign(window, { tour });
