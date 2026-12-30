// "‹ Trò chơi": the one label for going back to the shelf, everywhere (look §5). The "‹" is drawn, not read, so the
// link's name is "Trò chơi".
import type { MouseEvent } from 'react';
import { Link } from 'react-router';

/** `onLeave` takes a plain click instead of the link; a click that opens a tab or a window stays the browser's. */
export function BackToShelf({ onLeave }: { onLeave?: (() => void) | undefined }) {
  const click = (event: MouseEvent) => {
    if (!onLeave || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onLeave();
  };
  return (
    <Link className="tohe-button" to="/" onClick={click}>
      <span aria-hidden="true">‹</span> Trò chơi
    </Link>
  );
}
