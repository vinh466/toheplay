// `/play/:gameId`: plays one game (H2, H6–H8). A slim top bar, the frame filling the rest, and a short line or an
// error view on top of it. Placeholder copy `[A]`.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useParams } from 'react-router';
import { findGame, gameOrigin } from '../config.ts';
import { beforeInit } from '../host/before-init.ts';
import { PlayController, type PlayView } from '../host/controller.ts';
import { createGameFrame } from '../host/game-frame.ts';
import type { HubGame } from '../hub-game.ts';
import { deviceStore } from '../store/device.ts';
import { NotFound } from './not-found.tsx';

export function PlayRoute() {
  const { gameId } = useParams();
  const game = findGame(gameId);
  if (!game) return <NotFound />;
  return <Player key={game.id} game={game} />;
}

const starting: PlayView = { kind: 'starting' };
const noController = () => () => {};

const visibility = {
  hidden: () => document.visibilityState === 'hidden',
  onChange(listener: () => void) {
    document.addEventListener('visibilitychange', listener);
    return () => document.removeEventListener('visibilitychange', listener);
  },
};

function Player({ game }: { game: HubGame }) {
  const stage = useRef<HTMLDivElement>(null);
  const [controller, setController] = useState<PlayController>();

  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    const created = new PlayController({
      game,
      store: deviceStore(),
      createFrame: () =>
        createGameFrame({ container, game, gameOrigin: gameOrigin(game.id), hubOrigin: location.origin }),
      locks: navigator.locks,
      visibility,
      online: () => navigator.onLine,
      beforeInit,
    });
    setController(created);
    void created.start();
    return () => created.dispose();
  }, [game]);

  const view = useSyncExternalStore(controller?.subscribe ?? noController, controller?.getView ?? (() => starting));

  return (
    <div className="player">
      <header className="bar">
        <a href="/" aria-label="Về trang chủ">
          Tò He
        </a>
        <span className="title">{game.title.vi}</span>
      </header>
      <div className="stage" ref={stage}>
        <Overlay view={view} retry={() => controller?.retry()} />
      </div>
    </div>
  );
}

function Overlay({ view, retry }: { view: PlayView; retry: () => void }) {
  switch (view.kind) {
    case 'starting':
      return null;
    case 'playing':
      return view.restarted ? (
        <p className="notice" role="status">
          Đã cập nhật bản lưu.
        </p>
      ) : null;
    case 'other-tab':
      return <Message text="Trò này đang mở ở một thẻ khác." />;
    case 'stopped':
      return <Message text="Trò chơi đã dừng." retry={retry} />;
    case 'handshake-failed':
      return (
        <Message text={view.offline ? 'Trò này cần mạng để mở lần đầu.' : 'Không mở được trò này.'} retry={retry} />
      );
    case 'failed':
      return <Message text="Trò này gặp lỗi." retry={retry} />;
  }
}

function Message({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <div className="message" role="alert">
      <p>{text}</p>
      {retry ? (
        <button type="button" onClick={retry}>
          Thử lại
        </button>
      ) : null}
    </div>
  );
}
