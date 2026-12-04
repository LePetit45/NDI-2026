import './style.css';
import { museum } from './data/index.ts';
import { createMenu } from './ui/menu.ts';
import { createPlan } from './ui/plan.ts';
import { createSheet } from './ui/sheet.ts';
import { createTour } from './viewer/tour.ts';

// Entry point: the 360° tour fed by the museum data, with the exhibit sheet, the plan and the room menu.
// Welcome screen and room announcement come next; see the `poc` branch for a full example.

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `<div class="stage"><div id="viewer" class="viewer"></div></div>`;

/** Node id from the URL (`/#energie-entree`), if it exists (spec V10). */
const nodeFromHash = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  return museum.getNode(id) ? id : undefined;
};

const sheet = createSheet(app);
const plan = createPlan(app, {
  museum,
  onSelect: (nodeId) => void tour.goTo(nodeId),
});
const menu = createMenu(app, {
  museum,
  onRoom: (roomId) => void tour.goTo(museum.getRoom(roomId)!.entryNode),
  onPlan: () => plan.open(),
});

const tour = createTour(app.querySelector<HTMLElement>('#viewer')!, {
  museum,
  startNode: nodeFromHash() ?? museum.meta.startNode,
  onNodeChanged(node) {
    sheet.close();
    plan.setCurrent(node.id);
    menu.setCurrentRoom(node.room);
    history.replaceState(null, '', `#${node.id}`);
  },
  onItemSelected(item, node) {
    sheet.open(item, museum.getRoom(node.room)!);
  },
  showcaseInset: () => sheet.inset(),
});

window.addEventListener('hashchange', () => {
  const id = nodeFromHash();
  if (id) void tour.goTo(id);
});

// In development, `tour.view()` in the console gives the view direction in degrees, to place links and markers.
if (import.meta.env.DEV) Object.assign(window, { tour });
