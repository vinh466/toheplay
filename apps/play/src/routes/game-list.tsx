// `/play/`: the shelf (look §5; REQ-PLAY-002): the wordmark and the profile link, the install card, and one card per
// game the hub knows (H2) with its cover or colour band, its title and hook, and Chơi.
import { useState } from 'react';
import { Link } from 'react-router';
import { gameOrigin, games } from '../config.ts';
import type { HubGame } from '../hub-game.ts';
import { bandFor, bandLetter, coverUrl } from '../shelf.ts';
import { InstallCard } from './install-card.tsx';
import { useProfile } from './use-profile.ts';

export function GameList() {
  const state = useProfile();
  const username = state.loading ? undefined : state.profile?.username;
  return (
    <main className="page shelf">
      <header className="shelf-head">
        <h1 className="wordmark">Tò He</h1>
        <Link className="tohe-button" to="/me">
          {username ?? 'Hồ sơ'}
        </Link>
      </header>
      <InstallCard />
      {games.length === 0 ? (
        <p>Chưa có trò nào.</p>
      ) : (
        <ul className="cards">
          {games.map((game) => (
            <li key={game.id}>
              <GameCard game={game} />
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

function GameCard({ game }: { game: HubGame }) {
  const title = game.title.vi;
  return (
    <article className="card">
      <Cover game={game} />
      <div className="card-body">
        <h2 className="card-title">{title}</h2>
        {game.hook ? <p className="card-hook">{game.hook.vi}</p> : null}
        <Link className="tohe-button tohe-primary card-play" to={`/${game.id}`} aria-label={`Chơi ${title}`}>
          Chơi
        </Link>
      </div>
    </article>
  );
}

/** The cover from the game's origin; the band while there is none, or when it does not load (offline). */
function Cover({ game }: { game: HubGame }) {
  const [failed, setFailed] = useState(false);
  const src = coverUrl(game, gameOrigin(game.id));
  return (
    <div className={`card-band band-${bandFor(game.id)}`}>
      {src && !failed ? (
        <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
      ) : (
        <span aria-hidden="true">{bandLetter(game.title.vi)}</span>
      )}
    </div>
  );
}
