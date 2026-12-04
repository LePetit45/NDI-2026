import './style.css';
import { museum } from './data/index.ts';
import { createRemote } from './live/remote.ts';
import { createLiveVisit } from './live/visit.ts';
import { createMenu } from './ui/menu.ts';
import { createPlan } from './ui/plan.ts';
import { createSheet } from './ui/sheet.ts';
import { createVisitCode } from './ui/visit-code.ts';
import { createTour } from './viewer/tour.ts';

// Entry point: the 360° tour fed by the museum data, with the exhibit sheet, the plan, the room menu
// and the live visit (visit code, orders from an AI).
// Welcome screen and room announcement come next; see the `poc` branch for a full example.

const app = document.querySelector<HTMLDivElement>('#app')!;
app.innerHTML = `<div class="stage"><div id="viewer" class="viewer"></div></div>`;

/** Node id from the URL (`/#energie-entree`), if it exists (spec V10). */
const nodeFromHash = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  return museum.getNode(id) ? id : undefined;
};

// Live visit (spec § 5.4): the visit code, and the orders of an AI carried out on this screen.
// The view is read only once the server answers, after the tour below is created.
const visitCode = createVisitCode(app);
const live = createLiveVisit({
  view: () => ({ node: tour.currentNode().id, item: sheet.current(), yaw: Math.round(tour.view().yaw) }),
  onCommand: (command) => void remote.execute(command),
  onCode: visitCode.setCode,
  onStatus: visitCode.setStatus,
});

const sheet = createSheet(app, { onChange: () => live.report() });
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
    live.report();
  },
  onItemSelected(item, node) {
    sheet.open(item, museum.getRoom(node.room)!);
  },
  showcaseInset: () => sheet.inset(),
});

const remote = createRemote({ museum, tour, sheet });
tour.onViewChanged(() => live.report());

window.addEventListener('hashchange', () => {
  const id = nodeFromHash();
  if (id) void tour.goTo(id);
});

// In development, `tour.view()` in the console gives the view direction in degrees, to place links and markers.
if (import.meta.env.DEV) Object.assign(window, { tour });
