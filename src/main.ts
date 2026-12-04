import './style.css';
import { museum } from './data/index.ts';
import { createRemote } from './live/remote.ts';
import { countView } from './stats/count.ts';
import { createLiveVisit } from './live/visit.ts';
import { createBanner } from './ui/banner.ts';
import { createChat } from './ui/chat.ts';
import { createPlan } from './ui/plan.ts';
import { createRoute } from './ui/route.ts';
import { createSheet } from './ui/sheet.ts';
import { createShare } from './ui/share.ts';
import { createSlotMachine } from './ui/slot-machine.ts';
import { createVisitCode } from './ui/visit-code.ts';
import { showWelcome } from './ui/welcome.ts';
import { createTour } from './viewer/tour.ts';

// Entry point: the 360° tour fed by the museum data, with the welcome screen, the room announcements,
// the exhibit sheet, the plan, the live visit (visit code, orders from an AI) and the AI guide.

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

// AI guide (spec § 5.3): bound to this visit, its orders arrive through the live visit like any AI's.
createChat(app, { code: () => live.code() });

const sheet = createSheet(app, { onChange: () => live.report() });
const plan = createPlan(app, {
  museum,
  onSelect: (nodeId) => void tour.goTo(nodeId),
});
const banner = createBanner(app);
// Share the museum from the welcome screen, then the position the visitor stands at,
// through plain links (no script from the networks).
createShare(app, () => {
  if (!entered) return { title: 'Partager le musée', url: `${location.origin}/`, text: `${museum.meta.title} (${museum.meta.subtitle})` };
  const node = tour.currentNode();
  return {
    title: 'Partager cette position',
    url: `${location.origin}/#${node.id}`,
    text: `${museum.meta.title} : ${museum.getRoom(node.room)!.name} · ${node.name}`,
  };
});
const route = createRoute(museum);
// Slot machine of the hall: sends the visitor to a room drawn at random.
const slotMachine = createSlotMachine(app, {
  museum,
  onWin: (room) => void tour.goTo(room.entryNode),
});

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
    live.report();
    // Anonymous audience counters (no cookie, no identifier): a page load is a visit, a position a page view.
    countView(node.id, !previous);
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
  onSlotMachine() {
    sheet.close();
    slotMachine.open();
  },
  showcaseInset: () => sheet.inset(),
  // Showcases passing under the minimap would show through it.
  coveredAreas: () => [plan.minimapArea()].filter((area) => area !== undefined),
});

const remote = createRemote({ museum, tour, sheet, slotMachine });
tour.onViewChanged(() => live.report());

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
