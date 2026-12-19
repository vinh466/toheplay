// An unknown path or game id (H2). Copy: docs/architecture/look.md §5.
import { Link } from 'react-router';

export function NotFound() {
  return (
    <main className="page">
      <h1>Không có trang này.</h1>
      <p>
        <Link className="tohe-button" to="/">
          ‹ Trò chơi
        </Link>
      </p>
    </main>
  );
}
