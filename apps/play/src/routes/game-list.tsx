// `/play/`: the shelf (look §5; REQ-PLAY-002). The last game played fills the first screen with its own picture and its
// own lettering (the first game, for someone new); the others stand below as tiles.
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { gameOrigin, games } from '../config.ts';
import type { HubGame } from '../hub-game.ts';
import { pictureUrl, playedLine, type Shelved, shelve, tileLetter } from '../shelf.ts';
import { deviceStore } from '../store/device.ts';
import type { SaveRecord } from '../store/types.ts';
import { InstallCard } from './install-card.tsx';
import { useProfile } from './use-profile.ts';

export function GameList() {
  const state = useProfile();
  const profile = state.loading ? undefined : state.profile;
  const shelved = useShelved(profile?.id);
  const [first, ...others] = shelved ?? [];
  return (
    <main className="shelf">
      <header className="shelf-head">
        <h1 className="wordmark">Tò He</h1>
        <nav aria-label="Tò He">
          <Link className="tohe-button" to="/invite">
            Invite
          </Link>
          <Link className="tohe-button" to="/me">
            {profile?.username ?? 'Profile'}
          </Link>
        </nav>
      </header>
      {first ? <Stage key={first.game.id} shelved={first} /> : null}
      {/* Its place is kept while the device is read, so nothing below it jumps. */}
      {!shelved && games.length > 0 ? <div className="stage-hero" /> : null}
      <div className="shelf-rest">
        <InstallCard />
        {games.length === 0 ? <p>No games yet.</p> : null}
        {others.length > 0 ? (
          <section aria-labelledby="others">
            <h2 id="others">More games</h2>
            <ul className="tiles">
              {others.map(({ game }) => (
                <li key={game.id}>
                  <Tile game={game} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </div>
    </main>
  );
}

/**
 * The games in their order, once the device has said what was played. It stands still while the shelf is looked at, so
 * nothing moves under a finger, and is made again when the player comes back to the page. Only a shelf that opened with
 * nothing played follows its saves: on a new device they arrive from the server one by one.
 */
function useShelved(profileId: string | undefined): Shelved[] | undefined {
  const [shelved, setShelved] = useState<Shelved[]>();
  useEffect(() => {
    if (!profileId) return;
    let latest: SaveRecord[] = [];
    let follows: boolean | undefined;
    let shown = false;
    const show = () => setShelved(shelve(games, latest));
    const stop = deviceStore().watchRecords(profileId, (records) => {
      latest = records;
      follows ??= records.length === 0;
      if (follows || !shown) show();
      shown = true;
    });
    const back = () => {
      if (shown && !document.hidden) show();
    };
    document.addEventListener('visibilitychange', back);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', back);
    };
  }, [profileId]);
  return shelved;
}

function Stage({ shelved: { game, playedAt } }: { shelved: Shelved }) {
  const title = game.title.en;
  const origin = gameOrigin(game.id);
  const again = playedAt !== undefined;
  const line = again ? playedLine(playedAt, Date.now()) : game.hook?.en;
  return (
    <section className="stage-hero" aria-labelledby="stage-title">
      <HeroPicture
        tall={pictureUrl(game, game.poster ?? game.cover, origin)}
        wide={pictureUrl(game, game.cover ?? game.poster, origin)}
      />
      <div className="stage-words">
        <h2 id="stage-title">
          <Logo src={pictureUrl(game, game.logo, origin)} title={title} />
        </h2>
        {line ? <p>{line}</p> : null}
        <Link className="stage-play" to={`/${game.id}`} aria-label={`${again ? 'Continue' : 'Play'} ${title}`}>
          {again ? 'Continue' : 'Play'}
        </Link>
      </div>
    </section>
  );
}

/** Nothing when the picture is missing or does not load (offline): the dark stage and its words stay. */
function HeroPicture({ tall, wide }: { tall: string | undefined; wide: string | undefined }) {
  const [failed, setFailed] = useState(false);
  if (!tall || !wide || failed) return null;
  return (
    <picture>
      <source media="(min-width: 48rem), (orientation: landscape)" srcSet={wide} />
      <img className="stage-picture" src={tall} alt="" fetchPriority="high" onError={() => setFailed(true)} />
    </picture>
  );
}

function Logo({ src, title }: { src: string | undefined; title: string }) {
  const [failed, setFailed] = useState(false);
  return src && !failed ? <img className="stage-logo" src={src} alt={title} onError={() => setFailed(true)} /> : title;
}

function Tile({ game }: { game: HubGame }) {
  const [failed, setFailed] = useState(false);
  const title = game.title.en;
  const src = pictureUrl(game, game.poster ?? game.cover, gameOrigin(game.id));
  return (
    <Link className="tile" to={`/${game.id}`} aria-label={`Play ${title}`}>
      <span className="tile-picture">
        {src && !failed ? (
          <img src={src} alt="" loading="lazy" decoding="async" onError={() => setFailed(true)} />
        ) : (
          <span aria-hidden="true">{tileLetter(title)}</span>
        )}
      </span>
      <span className="tile-title">{title}</span>
    </Link>
  );
}
