// The client of hello: plain TypeScript and DOM. It counts taps toward the target, saves after each tap, stops on
// pause and restores the last save from init. Spec: docs/product/games/hello.md. The game kit's theme, sound and
// haptics (@toheplay/game-ui) are used here first, as the smallest example of them.
import { connect, GameSdkError, type Locale, type Session } from '@toheplay/game-sdk';
import { applyTheme, createHaptics, createSound } from '@toheplay/game-ui';
import manifest from '../game.json' with { type: 'json' };
import { type HelloState, hello, isHelloState, reachedTarget } from '../rules/index.ts';
import { holdScreen } from './screen.ts';

const copy = {
  vi: {
    target: (n: number) => `Chạm ${n} lần.`,
    reached: 'Đủ rồi! Chạm tiếp nếu bạn thích.',
    paused: 'Đang tạm dừng.',
    saveFailed: 'Chưa lưu được lần chạm này.',
    noHub: 'Hãy mở trò chơi này từ Tò He.',
    timeout: 'Không kết nối được với Tò He.',
    broken: 'Trò chơi này bị lỗi, không chạy được.',
  },
  en: {
    target: (n: number) => `Tap ${n} times.`,
    reached: 'Done! Keep tapping if you like.',
    paused: 'Paused.',
    saveFailed: 'This tap is not saved yet.',
    noHub: 'Open this game from Tò He.',
    timeout: 'Could not connect to Tò He.',
    broken: 'This game is broken and cannot start.',
  },
} satisfies Record<Locale, Record<string, unknown>>;

function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`#${id} is missing from index.html`);
  return found as T;
}

const title = element<HTMLHeadingElement>('title');
const target = element<HTMLParagraphElement>('target');
const button = element<HTMLButtonElement>('tap');
const status = element<HTMLParagraphElement>('status');

function play(session: Session): void {
  const text = copy[session.locale];
  document.documentElement.lang = session.locale;
  // The hub's theme and sound switch, then each change of them (ADR-0013). Muted also keeps the phone still `[A]`.
  const sound = createSound({ muted: session.muted });
  const haptics = createHaptics({ enabled: !session.muted });
  applyTheme(session.theme);
  session.onSettings((settings) => {
    applyTheme(settings.theme);
    sound.setMuted(settings.muted);
    haptics.setEnabled(!settings.muted);
  });
  document.title = manifest.title[session.locale];
  title.textContent = manifest.title[session.locale];

  let state: HelloState = isHelloState(session.lastSave) ? session.lastSave : hello.init(session.seed);
  let paused = false;

  const render = (message = '') => {
    target.textContent = text.target(state.target);
    button.textContent = String(state.taps);
    button.disabled = paused;
    status.textContent = paused ? text.paused : message || (reachedTarget(state) ? text.reached : '');
  };

  button.addEventListener('click', () => {
    if (paused) return;
    const before = reachedTarget(state);
    state = hello.apply(state, { type: 'tap' });
    if (!before && reachedTarget(state)) {
      sound.play('fanfare');
      haptics.play('success');
    } else {
      sound.play('pop');
      haptics.play('tap');
    }
    render();
    session.save(state).catch(() => render(text.saveFailed));
  });
  // Registered right after connect() resolves, before any other await, so no pause is missed.
  session.onPause(() => {
    paused = true;
    render();
  });
  session.onResume(() => {
    paused = false;
    render();
  });
  holdScreen(session);
  render();
}

connect({ manifest }).then(play, (error: unknown) => {
  const text = copy.vi;
  const code = error instanceof GameSdkError ? error.code : undefined;
  status.textContent = code === 'no-hub' ? text.noHub : code === 'handshake-timeout' ? text.timeout : text.broken;
});
