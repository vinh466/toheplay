// `/play/:gameId`: plays one game (H2, H6–H8; look §5). A top bar with the one way back, the title and the sound
// switch, the frame filling the rest, and a line or a message over it. A game with `screen: "whole"` holds the whole
// screen while it runs, and the bar is there only when the hub itself speaks (ADR-0018). Copy: docs/architecture/look.md
// §5.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useNavigate, useParams } from 'react-router';
import { findGame, gameOrigin } from '../config.ts';
import { BackKeeper } from '../host/back.ts';
import { PlayController, type PlayView, type Visibility } from '../host/controller.ts';
import { createGameFrame } from '../host/game-frame.ts';
import { type InsetsSource, pageInsets } from '../host/insets.ts';
import { turnLine, wrongWayQuery } from '../host/orientation.ts';
import { pageSettings, type SettingsSource, withInsets } from '../host/settings.ts';
import type { HubGame } from '../hub-game.ts';
import { deviceStore } from '../store/device.ts';
import { beforeInit } from '../sync/runtime.ts';
import { BackToShelf } from './back-to-shelf.tsx';
import { Delayed, Waiting } from './delayed.tsx';
import { InviteSheet } from './invite.tsx';
import { NotFound } from './not-found.tsx';

export function PlayRoute() {
  const { gameId } = useParams();
  const game = findGame(gameId);
  if (!game) return <NotFound />;
  return <Player key={game.id} game={game} />;
}

/** How long a game that holds the whole screen may open before the hub shows its bar, with the way out, and a word `[A]`. */
const SLOW_MS = 3_000;

const starting: PlayView = { kind: 'starting' };
const noController = () => () => {};
const never = { matches: false, addEventListener() {}, removeEventListener() {} };

/** The page's theme and sound setting, one for every game the page opens (ADR-0013). */
let settings: SettingsSource | undefined;
function hubSettings() {
  settings ??= pageSettings();
  return settings;
}

/** What the notch takes of the page, one for every game that holds the whole screen (ADR-0018). */
let insets: InsetsSource | undefined;
function hubInsets() {
  insets ??= pageInsets();
  return insets;
}

/** Hidden when the page is, or when the game is held the wrong way: either pauses it (H13; ADR-0013). */
function pageVisibility(wrongWay: Pick<MediaQueryList, 'matches' | 'addEventListener' | 'removeEventListener'>) {
  return {
    hidden: () => document.visibilityState === 'hidden' || wrongWay.matches,
    onChange(listener: () => void) {
      document.addEventListener('visibilitychange', listener);
      wrongWay.addEventListener('change', listener);
      return () => {
        document.removeEventListener('visibilitychange', listener);
        wrongWay.removeEventListener('change', listener);
      };
    },
  } satisfies Visibility;
}

function Player({ game }: { game: HubGame }) {
  const stage = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLElement>(null);
  const navigate = useNavigate();
  const whole = game.screen === 'whole';
  const [controller, setController] = useState<PlayController>();
  const source = hubSettings();
  const sound = useSyncExternalStore(source.onChange, source.current);
  const wrongWay = useMemo(() => {
    const query = wrongWayQuery(game.orientation);
    return query ? matchMedia(query) : never;
  }, [game.orientation]);
  const turned = useSyncExternalStore(
    (listener) => {
      wrongWay.addEventListener('change', listener);
      return () => wrongWay.removeEventListener('change', listener);
    },
    () => wrongWay.matches,
  );

  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    const back = whole ? new BackKeeper(window, () => created.back()) : undefined;
    const created: PlayController = new PlayController({
      game,
      store: deviceStore(),
      createFrame: () =>
        createGameFrame({ container, game, gameOrigin: gameOrigin(game.id), hubOrigin: location.origin }),
      locks: navigator.locks,
      visibility: pageVisibility(wrongWay),
      online: () => navigator.onLine,
      beforeInit,
      settings: whole ? withInsets(source, hubInsets()) : source,
      onLeave: () => {
        if (back) back.leave(() => void navigate('/', { replace: true }));
        else void navigate('/');
      },
    });
    if (back) {
      created.subscribe(() => {
        const now = created.getView();
        if (now.kind === 'playing' && now.ready) back.keep();
      });
    }
    setController(created);
    void created.start();
    return () => {
      back?.stop();
      created.dispose();
    };
  }, [game, whole, wrongWay, source, navigate]);

  const view = useSyncExternalStore(controller?.subscribe ?? noController, controller?.getView ?? (() => starting));

  // The turn line only over a game that runs or starts: an error view and its Try again stay.
  const turnTo =
    turned && game.orientation !== 'any' && (view.kind === 'playing' || view.kind === 'starting')
      ? game.orientation
      : undefined;
  const runs = view.kind === 'playing' && view.ready && !turnTo;
  const silent = whole && runs && view.silent;
  const holds = whole && runs && !view.silent;
  /** Its own loading is what the player sees then, not the hub's. */
  const opens = whole && !turnTo && (view.kind === 'starting' || (view.kind === 'playing' && !view.ready));

  // The keyboard follows who holds the screen: the game, or the hub's bar over a silent one.
  useEffect(() => {
    if (silent) bar.current?.querySelector('a')?.focus();
    else if (holds) stage.current?.querySelector('iframe')?.focus();
  }, [silent, holds]);

  const header = (
    <header className={silent ? 'bar bar-over' : 'bar'} ref={bar}>
      {/* As for "back": the game's entry in the history becomes the shelf's. */}
      <BackToShelf onLeave={whole && controller ? () => void controller.leave() : undefined} />
      <h1 className="bar-title">{game.title.en}</h1>
      {silent ? (
        <p className="visually-hidden" role="alert">
          The game does not answer.
        </p>
      ) : null}
      <button type="button" onClick={() => source.setMuted(!sound.muted)}>
        {sound.muted ? 'Sound on' : 'Sound off'}
      </button>
    </header>
  );

  return (
    <div className={whole ? 'player player-whole' : 'player'}>
      {holds ? null : opens ? <Delayed ms={SLOW_MS}>{header}</Delayed> : header}
      <div className="stage" ref={stage}>
        {turnTo ? (
          <Message text={turnLine(turnTo)} />
        ) : (
          <Overlay view={view} {...(whole ? { ms: SLOW_MS } : {})} retry={() => controller?.retry()} />
        )}
      </div>
      {view.kind === 'playing' && view.inviting ? (
        <InviteSheet game={game} close={() => controller?.closeInvite()} />
      ) : null}
    </div>
  );
}

function Overlay({ view, ms, retry }: { view: PlayView; ms?: number; retry: () => void }) {
  const waiting = <Waiting text="Opening…" {...(ms === undefined ? {} : { ms })} />;
  switch (view.kind) {
    case 'starting':
      return waiting;
    case 'playing':
      if (view.restarted) {
        return (
          <p className="notice" role="status">
            Your newest save is here.
          </p>
        );
      }
      return view.ready ? null : waiting;
    case 'other-tab':
      return <Message text="This game is open in another tab." />;
    case 'stopped':
      return <Message text="The game has stopped." retry={retry} />;
    case 'handshake-failed':
      return (
        <Message
          text={
            view.offline ? 'You need to be online to open this game for the first time.' : 'This game did not open.'
          }
          retry={retry}
        />
      );
    case 'failed':
      return <Message text="Something went wrong in this game." retry={retry} />;
  }
}

function Message({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="message" role="alert">
      <p>{text}</p>
      {retry ? (
        <button type="button" className="tohe-primary" onClick={retry}>
          Try again
        </button>
      ) : null}
    </div>
  );
}
