// An unknown path or game id (H2). Copy: docs/architecture/look.md §5.
import { BackToShelf } from './back-to-shelf.tsx';

export function NotFound() {
  return (
    <main className="page">
      <h1>Không có trang này.</h1>
      <p>
        <BackToShelf />
      </p>
    </main>
  );
}
