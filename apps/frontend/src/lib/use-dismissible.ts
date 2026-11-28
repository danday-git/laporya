import { useEffect, useRef } from 'react';

type DismissReason = 'outside' | 'focus' | 'escape';

/** Close a non-modal popup when interaction leaves its trigger/panel. */
export function useDismissible<T extends HTMLElement>(
  open: boolean,
  dismiss: (reason: DismissReason) => void,
) {
  const ref = useRef<T>(null);
  const dismissRef = useRef(dismiss);
  dismissRef.current = dismiss;
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !ref.current?.contains(event.target))
        dismissRef.current('outside');
    };
    const tabAway = (event: KeyboardEvent) => {
      if (event.key === 'Tab' && !ref.current?.contains(document.activeElement))
        dismissRef.current('focus');
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      dismissRef.current('escape');
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keyup', tabAway);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keyup', tabAway);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);
  return ref;
}
