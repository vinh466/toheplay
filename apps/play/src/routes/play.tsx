// `/play/:gameId`: plays one game (H2, H6–H8; look §5). A top bar with the one way back, the title and the sound
// switch, the frame filling the rest, and a line or a message over it. Copy: docs/architecture/look.md §5.
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useParams } from 'react-router';
import { findGame, gameOrigin } from '../config.ts';
import { PlayController, type PlayView, type Visibility } from '../host/controller.ts';
import { createGameFrame } from '../host/game-frame.ts';
import { turnLine, wrongWayQuery } from '../host/orientation.ts';
import { pageSettings } from '../host/settings.ts';
import type { HubGame } from '../hub-game.ts';
import { deviceStore } from '../store/device.ts';
import { beforeInit } from '../sync/runtime.ts';
import { BackToShelf } from './back-to-shelf.tsx';
import { Waiting } from './delayed.tsx';
import { NotFound } from './not-found.tsx';

export function PlayRoute() {
  const { gameId } = useParams();
  const game = findGame(gameId);
  if (!game) return <NotFound />;
  return <Player key={game.id} game={game} />;
}

const starting: PlayView = { kind: 'starting' };
const noController = () => () => {};
const never = { matches: false, addEventListener() {}, removeEventListener() {} };

/** The page's theme and sound setting, one for every game the page opens (ADR-0013). */
let settings: ReturnType<typeof pageSettings> | undefined;
function hubSettings() {
  settings ??= pageSettings();
  return settings;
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
    const created = new PlayController({
      game,
      store: deviceStore(),
      createFrame: () =>
        createGameFrame({ container, game, gameOrigin: gameOrigin(game.id), hubOrigin: location.origin }),
      locks: navigator.locks,
      visibility: pageVisibility(wrongWay),
      online: () => navigator.onLine,
      beforeInit,
      settings: source,
    });
    setController(created);
    void created.start();
    return () => created.dispose();
  }, [game, wrongWay, source]);

  const view = useSyncExternalStore(controller?.subscribe ?? noController, controller?.getView ?? (() => starting));

  return (
    <div className="player">
      <header className="bar">
        <BackToShelf />
        <h1 className="bar-title">{game.title.vi}</h1>
        <button type="button" onClick={() => source.setMuted(!sound.muted)}>
          {sound.muted ? 'Bật tiếng' : 'Tắt tiếng'}
        </button>
      </header>
      <div className="stage" ref={stage}>
        {/* The turn line only over a game that runs or starts: an error view and its Thử lại stay. */}
        {turned && game.orientation !== 'any' && (view.kind === 'playing' || view.kind === 'starting') ? (
          <Message text={turnLine(game.orientation)} />
        ) : (
          <Overlay view={view} retry={() => controller?.retry()} />
        )}
      </div>
    </div>
  );
}

function Overlay({ view, retry }: { view: PlayView; retry: () => void }) {
  switch (view.kind) {
    case 'starting':
      return <Waiting text="Đang mở…" />;
    case 'playing':
      if (view.restarted) {
        return (
          <p className="notice" role="status">
            Đã lấy bản lưu mới nhất.
          </p>
        );
      }
      return view.ready ? null : <Waiting text="Đang mở…" />;
    case 'other-tab':
      return <Message text="Trò này đang mở ở thẻ khác." />;
    case 'stopped':
      return <Message text="Trò chơi đã dừng." retry={retry} />;
    case 'handshake-failed':
      return (
        <Message text={view.offline ? 'Trò này cần mạng để mở lần đầu.' : 'Chưa mở được trò này.'} retry={retry} />
      );
    case 'failed':
      return <Message text="Trò này vừa gặp lỗi." retry={retry} />;
  }
}

function Message({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="message" role="alert">
      <p>{text}</p>
      {retry ? (
        <button type="button" className="tohe-primary" onClick={retry}>
          Thử lại
        </button>
      ) : null}
    </div>
  );
}
