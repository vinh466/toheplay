// `/play/`: every game the hub knows, one link each (H2), and the profile screen (K5b, B13). Placeholder copy `[A]`; P1 designs the shelf.
import { Link } from 'react-router';
import { games } from '../config.ts';

export function GameList() {
  return (
    <main className="page">
      <h1>Trò chơi</h1>
      <ul className="games">
        {games.map((game) => (
          <li key={game.id}>
            <Link to={`/${game.id}`}>{game.title.vi}</Link>
          </li>
        ))}
      </ul>
      <p>
        <Link to="/me">Hồ sơ của bạn</Link>
      </p>
      <p>
        <a href="/">Về trang chủ</a>
      </p>
    </main>
  );
}
