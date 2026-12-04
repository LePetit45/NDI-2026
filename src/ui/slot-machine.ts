// Slot machine of the hall: a game window opened by the point on the machine in the panorama.
// Pull the lever (drag it down, or click it) or press "Lancer": the reels spin through the themed rooms and
// always stop on three identical rooms, then a 3 s countdown takes the visitor to that room.
// An AI (guide or MCP assistant) can also play it for the visitor: the server draws the room, `play()` pulls the lever.

import { gsap } from 'gsap';
import type { Museum, Room } from '../data/museum.ts';
import { prefersReducedMotion } from '../viewer/motion.ts';
import './slot-machine.css';

export type SlotMachine = ReturnType<typeof createSlotMachine>;

export type SlotMachineOptions = {
  museum: Museum;
  /** The countdown is over: take the visitor to this room. */
  onWin: (room: Room) => void;
};

/** Symbols scrolled by each reel before it stops (the last one is the room drawn). */
const SPIN_SYMBOLS = [14, 20, 26];
/** Spin of each reel (s): they stop one after the other. */
const SPIN_SECONDS = [1.4, 1.9, 2.4];
const COUNTDOWN = 3;
/** Share of the lever's travel past which releasing it starts the game. */
const PULL_THRESHOLD = 0.6;

type Symbol = { room: Room; image: string | null };

export function createSlotMachine(parent: HTMLElement, { museum, onWin }: SlotMachineOptions) {
  // One symbol per themed room, with the picture of its first item that has one.
  const symbols: Symbol[] = museum.rooms
    .filter((room) => room.kind === 'theme')
    .map((room) => ({ room, image: museum.itemsIn(room.id).find((item) => item.image)?.image ?? null }));

  const dialog = document.createElement('dialog');
  dialog.className = 'slot';
  dialog.setAttribute('aria-labelledby', 'slot-title');
  dialog.innerHTML = `
    <button type="button" class="slot__close" aria-label="Fermer la machine à sous">
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
    </button>
    <header class="slot__head">
      <p class="slot__kicker">Hall · Machine à sous</p>
      <h2 class="slot__title" id="slot-title">Une salle au hasard</h2>
    </header>
    <div class="slot__machine">
      <div class="slot__cabinet">
        <div class="slot__window">
          <div class="slot__reel"><div class="slot__strip"></div></div>
          <div class="slot__reel"><div class="slot__strip"></div></div>
          <div class="slot__reel"><div class="slot__strip"></div></div>
        </div>
        <p class="slot__status" aria-live="polite"></p>
        <button type="button" class="slot__spin">Lancer</button>
      </div>
      <div class="slot__lever">
        <span class="slot__lever-rod"></span>
        <span class="slot__lever-pivot"></span>
        <button type="button" class="slot__lever-knob" aria-label="Baisser le levier"></button>
      </div>
    </div>`;
  parent.appendChild(dialog);

  const part = <T extends HTMLElement>(selector: string) => dialog.querySelector<T>(selector)!;
  const strips = [...dialog.querySelectorAll<HTMLElement>('.slot__strip')];
  const status = part('.slot__status');
  const spinButton = part<HTMLButtonElement>('.slot__spin');
  const lever = part('.slot__lever');
  const knob = part<HTMLButtonElement>('.slot__lever-knob');

  /** Symbol shown by each reel, to start the next spin from it. */
  let shown = [0, 1, 2].map((k) => k % symbols.length);
  let busy = false;
  let timeline: gsap.core.Timeline | null = null;
  let countdown: number | undefined;

  strips.forEach((strip, k) => strip.replaceChildren(tile(symbols[shown[k]])));
  setStatus('Tentez votre chance !');

  function tile({ room, image }: Symbol): HTMLElement {
    const el = document.createElement('div');
    el.className = 'slot__symbol';
    el.style.setProperty('--c', room.color);
    if (image) el.style.backgroundImage = `url("${image}")`;
    const name = document.createElement('span');
    name.className = 'slot__symbol-name';
    name.textContent = room.name;
    el.append(name);
    return el;
  }

  function setStatus(text: string, countdownValue?: number) {
    status.replaceChildren(text);
    if (countdownValue !== undefined) {
      const n = document.createElement('span');
      n.className = 'slot__count';
      n.textContent = String(countdownValue);
      status.append(' ', n);
    }
  }

  function setBusy(value: boolean) {
    busy = value;
    spinButton.disabled = value;
    knob.disabled = value;
    dialog.classList.toggle('slot--busy', value);
  }

  /** Spins the reels; they stop on symbol `won`, drawn here unless given. */
  function spin(won = randomIndex(symbols.length)) {
    if (busy || symbols.length === 0) return;
    setBusy(true);
    setStatus('Ça tourne…');
    dialog.classList.remove('slot--won');

    const reduced = prefersReducedMotion();
    timeline = gsap.timeline({ onComplete: () => win(symbols[won]) });
    strips.forEach((strip, k) => {
      // Strip: the symbol shown now, random symbols, then the room drawn. It scrolls up to its last symbol.
      const count = reduced ? 1 : SPIN_SYMBOLS[k];
      const sequence = [shown[k], ...Array.from({ length: count - 1 }, () => randomIndex(symbols.length)), won];
      strip.replaceChildren(...sequence.map((i) => tile(symbols[i])));
      gsap.set(strip, { yPercent: 0 });
      const step = 100 / sequence.length;
      timeline!.to(
        strip,
        { yPercent: -step * (sequence.length - 1), duration: reduced ? 0.2 : SPIN_SECONDS[k], ease: reduced ? 'none' : 'back.out(0.8)' },
        0,
      );
    });
    shown = [won, won, won];
  }

  function win(symbol: Symbol) {
    timeline = null;
    // Keep only the symbol drawn on each reel.
    strips.forEach((strip) => {
      strip.replaceChildren(tile(symbol));
      gsap.set(strip, { yPercent: 0 });
    });
    dialog.classList.add('slot--won');
    let left = COUNTDOWN;
    setStatus(`${symbol.room.name} ! Départ dans`, left);
    countdown = window.setInterval(() => {
      left -= 1;
      if (left > 0) {
        setStatus(`${symbol.room.name} ! Départ dans`, left);
        return;
      }
      stopCountdown();
      dialog.close();
      onWin(symbol.room);
    }, 1000);
  }

  function stopCountdown() {
    window.clearInterval(countdown);
    countdown = undefined;
  }

  // Lever: a rod pivoting at mid-height, its ball pulled from the top to the bottom (towards the visitor).
  // Drag the ball down and release it past the threshold, or just click it (or Enter / Space).
  const rod = part('.slot__lever-rod');
  const leverPull = { t: 0 };
  let drag: { startY: number; startT: number; moved: boolean } | null = null;

  function drawLever() {
    const t = leverPull.t;
    const height = lever.clientHeight;
    const ball = knob.offsetHeight;
    const pivot = height / 2;
    const centre = ball / 2 + t * (height - ball);
    knob.style.transform = `translateY(${centre - ball / 2}px) scale(${1 + 0.22 * Math.sin(Math.PI * t)})`;
    rod.style.top = `${Math.min(centre, pivot)}px`;
    rod.style.height = `${Math.abs(centre - pivot)}px`;
  }

  function moveLever(t: number, duration: number, ease: string) {
    return gsap.to(leverPull, { t, duration: prefersReducedMotion() ? 0 : duration, ease, onUpdate: drawLever, overwrite: true });
  }
  const releaseLever = () => moveLever(0, 0.6, 'elastic.out(1, 0.45)');

  function pull(won?: number) {
    if (busy) return;
    moveLever(1, 0.22, 'power2.in').then(() => {
      spin(won);
      releaseLever();
    });
  }

  knob.addEventListener('pointerdown', (event) => {
    if (busy) return;
    gsap.killTweensOf(leverPull);
    drag = { startY: event.clientY, startT: leverPull.t, moved: false };
    knob.setPointerCapture(event.pointerId);
  });
  knob.addEventListener('pointermove', (event) => {
    if (!drag) return;
    const dy = event.clientY - drag.startY;
    if (Math.abs(dy) > 4) drag.moved = true;
    leverPull.t = Math.min(Math.max(drag.startT + dy / (lever.clientHeight - knob.offsetHeight), 0), 1);
    drawLever();
  });
  const release = () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    if (!moved) return;     // a plain click: handled by the click event
    if (leverPull.t >= PULL_THRESHOLD) spin();
    releaseLever();
  };
  knob.addEventListener('pointerup', release);
  knob.addEventListener('pointercancel', release);
  knob.addEventListener('click', () => {
    // After a drag the click is ignored: the release already handled it.
    if (leverPull.t > 0.02) return;
    pull();
  });
  requestAnimationFrame(drawLever);
  // The lever's size depends on the screen (slot-machine.css).
  window.addEventListener('resize', () => dialog.open && drawLever());

  spinButton.addEventListener('click', () => spin());
  part('.slot__close').addEventListener('click', () => dialog.close());
  // Click on the backdrop closes the window.
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  dialog.addEventListener('close', () => {
    // Closed during a spin or the countdown: the game is cancelled.
    timeline?.kill();
    timeline = null;
    stopCountdown();
    strips.forEach((strip, k) => {
      strip.replaceChildren(tile(symbols[shown[k]]));
      gsap.set(strip, { yPercent: 0 });
    });
    gsap.killTweensOf(leverPull);
    leverPull.t = 0;
    drawLever();
    dialog.classList.remove('slot--won');
    setStatus('Tentez votre chance !');
    setBusy(false);
  });

  return {
    open() {
      if (!dialog.open) dialog.showModal();
      drawLever();
      spinButton.focus();
    },
    close: () => dialog.close(),
    /**
     * Plays for the visitor (order of an AI): opens the machine and pulls the lever; the reels stop on `roomId`.
     * Returns false if that room is not on the reels or a game is already running.
     */
    play(roomId: string): boolean {
      const won = symbols.findIndex((symbol) => symbol.room.id === roomId);
      if (won < 0 || busy) return false;
      if (!dialog.open) dialog.showModal();
      drawLever();
      pull(won);
      return true;
    },
  };
}

/** Uniform random integer in [0, n). */
function randomIndex(n: number): number {
  const [value] = crypto.getRandomValues(new Uint32Array(1));
  return value % n;
}
