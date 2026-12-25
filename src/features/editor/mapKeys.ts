// The editor listens to the keyboard on the whole window, because the map itself rarely has the
// focus. These are the moments when a key is meant for something else on the screen.

/** True when a key belongs to a focused control, or to a window or menu open over the map. */
export function keyIsForInterface(target: EventTarget | null): boolean {
  // A closing window may still be in the page for its animation.
  if (
    document.querySelector(
      '[role="dialog"]:not([data-state="closed"]), [role="alertdialog"]:not([data-state="closed"]), [role="menu"]:not([data-state="closed"])',
    )
  )
    return true;
  return target instanceof Element && Boolean(target.closest("button, a[href], select"));
}
