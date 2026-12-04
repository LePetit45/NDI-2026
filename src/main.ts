import './style.css';
import { museum } from './data/index.ts';
import { createBanner } from './ui/banner.ts';
import { createMenu } from './ui/menu.ts';
import { createPlan } from './ui/plan.ts';
import { createRoute } from './ui/route.ts';
import { createSheet } from './ui/sheet.ts';
import { showWelcome } from './ui/welcome.ts';
import { createTour } from './viewer/tour.ts';

// Entry point: the 360° tour fed by the museum data, with the welcome screen, the room announcements,
// the exhibit sheet, the plan and the room menu.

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
const banner = createBanner(app);
const route = createRoute(museum);

/** A deep link goes straight to its position; otherwise the visit starts with the welcome screen (spec V1). */
const deepLink = nodeFromHash();
/** Room announcements wait until the visitor has entered. */
let entered = Boolean(deepLink);

const tour = createTour(app.querySelector<HTMLElement>('#viewer')!, {
  museum,
  startNode: deepLink ?? museum.meta.startNode,
  onNodeChanged(node, previous) {
    sheet.close();
    plan.setCurrent(node.id);
    menu.setCurrentRoom(node.room);
    // Behind the welcome screen the URL stays bare, so that reloading the page shows it again.
    if (!entered) return;
    history.replaceState(null, '', `#${node.id}`);
    if (node.room === previous?.room) return;
    // Spec V5: announce every new room, whatever the way in; the loop can be walked both ways.
    const step = route.enter(node.room, previous?.room);
    if (step.remaining === 0) banner.farewell(step.room);
    else banner.announce(step);
  },
  onItemSelected(item, node) {
    sheet.open(item, museum.getRoom(node.room)!);
  },
  showcaseInset: () => sheet.inset(),
});

if (!deepLink) {
  void showWelcome(app, museum, tour).entered.then(() => {
    entered = true;
    const node = tour.currentNode();
    history.replaceState(null, '', `#${node.id}`);
    banner.announce(route.enter(node.room));
  });
}

window.addEventListener('hashchange', () => {
  const id = nodeFromHash();
  if (id) void tour.goTo(id);
});

// In development, `tour.view()` in the console gives the view direction in degrees, to place links and markers,
// and `banner.farewell(museum.getRoom('hall'))` replays the end of the visit.
if (import.meta.env.DEV) Object.assign(window, { tour, banner, museum });
