// "‹ Trò chơi": the one label for going back to the shelf, everywhere (look §5). The "‹" is drawn, not read, so the
// link's name is "Trò chơi".
import { Link } from 'react-router';

export function BackToShelf() {
  return (
    <Link className="tohe-button" to="/">
      <span aria-hidden="true">‹</span> Trò chơi
    </Link>
  );
}
