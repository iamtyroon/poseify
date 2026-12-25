// v-tip: a tooltip with a name, a shortcut and one line of help. The first one
// waits; moving to a neighbour shows the next at once. Keyboard focus shows it
// too. The element still needs its own accessible name.

import type { Directive } from "vue";

export interface Tip {
  name: string;
  /** Shortcut, e.g. "Shift R". */
  key?: string;
  desc?: string;
}

const FIRST_DELAY_MS = 350;
const NEIGHBOUR_WINDOW_MS = 400;
const GAP = 10;
const EDGE = 8;

const tips = new WeakMap<HTMLElement, Tip>();
let bubble: HTMLElement | null = null;
let timer: number | undefined;
let hiddenAt = -Infinity;
let owner: HTMLElement | null = null;

function line(tag: string, text: string): HTMLElement {
  const el = document.createElement(tag);
  el.textContent = text;
  return el;
}

function show(target: HTMLElement): void {
  const tip = tips.get(target);
  if (!tip || !target.isConnected) return;
  bubble ??= document.body.appendChild(Object.assign(document.createElement("div"), { className: "tip" }));
  // Labels repeat the accessible name, so the bubble is visual only.
  bubble.setAttribute("aria-hidden", "true");
  const head = line("b", tip.name);
  if (tip.key) head.append(line("kbd", tip.key));
  bubble.replaceChildren(head, ...(tip.desc ? [line("p", tip.desc)] : []));
  bubble.hidden = false;
  owner = target;
  const box = target.getBoundingClientRect();
  const { offsetWidth: width, offsetHeight: height } = bubble;
  const left = Math.min(Math.max(EDGE, box.left + box.width / 2 - width / 2), innerWidth - width - EDGE);
  const above = box.top > innerHeight / 2;
  bubble.style.left = `${left}px`;
  bubble.style.top = `${above ? box.top - height - GAP : box.bottom + GAP}px`;
}

function hide(): void {
  window.clearTimeout(timer);
  if (!bubble || bubble.hidden) return;
  bubble.hidden = true;
  owner = null;
  hiddenAt = performance.now();
}

function onEnter(event: PointerEvent): void {
  if (event.pointerType === "touch") return;
  const target = event.currentTarget as HTMLElement;
  const wait = performance.now() - hiddenAt < NEIGHBOUR_WINDOW_MS ? 0 : FIRST_DELAY_MS;
  window.clearTimeout(timer);
  timer = window.setTimeout(() => show(target), wait);
}

function onFocus(event: FocusEvent): void {
  const target = event.currentTarget as HTMLElement;
  if (target.matches(":focus-visible")) show(target);
}

const read = (value: Tip | string): Tip => (typeof value === "string" ? { name: value } : value);

export const vTip: Directive<HTMLElement, Tip | string> = {
  mounted(el, { value }) {
    tips.set(el, read(value));
    el.addEventListener("pointerenter", onEnter);
    el.addEventListener("pointerleave", hide);
    el.addEventListener("pointerdown", hide);
    el.addEventListener("focus", onFocus);
    el.addEventListener("blur", hide);
  },
  updated(el, { value }) {
    tips.set(el, read(value));
  },
  unmounted(el) {
    if (owner === el) hide();
  },
};
