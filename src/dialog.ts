import type { RefObject } from 'preact';
import { useEffect, useRef } from 'preact/hooks';

/** `closedby` is not in the DOM typings yet. Spread this onto a `<dialog>` that light-dismisses. */
export const LIGHT_DISMISS = { closedby: 'any' } as object;

const outside = (e: PointerEvent, d: HTMLElement) => {
  const r = d.getBoundingClientRect();
  return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
};

/**
 * Opens the dialog as a modal on mount. The browser supplies the top layer, the inert page, focus
 * containment, Esc and the Android back gesture. `onClose` runs when the browser closes it that way; closing
 * through state just unmounts, which fires nothing. `onBack` may claim an Esc or back gesture by returning
 * true, and the dialog opens again. A press outside the box always closes; Safari has no `closedby`, so
 * there a press and release outside stands in for light dismiss.
 */
export function useModal(ref: RefObject<HTMLDialogElement | null>, onClose: () => void, onBack?: () => boolean) {
  const handlers = useRef({ onClose, onBack });
  handlers.current = { onClose, onBack };
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    // focuses the [autofocus] control, else the first one
    if (!d.open) d.showModal();

    let pressed = false;
    const onNativeClose = () => {
      // Reopening, unlike cancelling the close request, also works for several back gestures in a row.
      if (!pressed && handlers.current.onBack?.()) {
        d.dataset['again'] = '';
        d.showModal();
      } else handlers.current.onClose();
    };
    d.addEventListener('close', onNativeClose);
    const down = (e: PointerEvent) => (pressed = outside(e, d));
    const up = (e: PointerEvent) => pressed && outside(e, d) && d.close();
    const polyfill = !('closedBy' in HTMLDialogElement.prototype);
    d.addEventListener('pointerdown', down);
    if (polyfill) d.addEventListener('pointerup', up);
    return () => {
      d.removeEventListener('close', onNativeClose);
      d.removeEventListener('pointerdown', down);
      d.removeEventListener('pointerup', up);
    };
  }, [ref]);
}
