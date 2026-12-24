import { DestroyRef, Signal, signal } from '@angular/core';

/** The part of the page that a phone shows at this moment: where it begins, counted from the page's top edge, and how high it is, in CSS pixels. */
export interface SeenBox {
  top: number;
  height: number;
}

/**
 * The part of the page that is in sight, as a signal that follows it (the
 * plan is forclaude/call-and-live-additions-plan-1.md). A phone's keyboard
 * covers the lower part of a page and leaves the page's own size as it
 * was, so a layer that fills the screen (`position: fixed; inset: 0`)
 * would have its lower edge, and a text box there, under the keyboard.
 * Such a layer takes this box as its place while a text box in it is in
 * use: it then ends where the keyboard begins. Two layers do: the screen
 * of a video call while its chat panel is open (pages/call.page.ts), and
 * the whole-screen view of a live picture while a comment is written
 * (components/live-post.component.ts).
 *
 * Null in a browser that does not say what is in sight, and while the
 * person has made the page larger with two fingers, which shows less of
 * the page too and is no keyboard: the layer then keeps the whole screen. The listeners are taken off when `destroyRef` says
 * that their owner is gone.
 */
/** True while a phone's keyboard is up, by what is in sight of the page: less than three quarters of the page's height. The page's height is read from the document: Safari on an iPhone gives the window's own height as what is in sight. */
export function keyboardUp(box: SeenBox | null): boolean {
  return box !== null && box.height < document.documentElement.clientHeight * 0.75;
}

export function seenBox(destroyRef: DestroyRef): Signal<SeenBox | null> {
  const box = signal<SeenBox | null>(null);
  const view = window.visualViewport;
  if (!view) return box;
  const read = (): void => {
    const next = view.scale > 1.05 ? null : { top: Math.round(view.offsetTop), height: Math.round(view.height) };
    const held = box();
    if (next?.top !== held?.top || next?.height !== held?.height) box.set(next);
  };
  read();
  view.addEventListener('resize', read);
  view.addEventListener('scroll', read);
  destroyRef.onDestroy(() => {
    view.removeEventListener('resize', read);
    view.removeEventListener('scroll', read);
  });
  return box;
}
