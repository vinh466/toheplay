// What hello needs when it holds the whole screen (ADR-0018): its own way to leave, its own sound switch, room for the
// notch, and an answer to "back". The first "back" opens the menu; with the menu open, "back" leaves.
import type { Session } from '@toheplay/game-sdk';
import './screen.css';

const copy = {
  vi: { menu: 'Nghỉ', leave: 'Rời trò chơi', on: 'Tắt tiếng', off: 'Bật tiếng', close: 'Chơi tiếp' },
  en: { menu: 'Break', leave: 'Leave the game', on: 'Sound off', off: 'Sound on', close: 'Play on' },
};

function button(id: string, text: string, press: () => void): HTMLButtonElement {
  const made = document.createElement('button');
  made.type = 'button';
  made.id = id;
  made.textContent = text;
  made.addEventListener('click', press);
  return made;
}

export function holdScreen(session: Session): void {
  const text = copy[session.locale];
  const menu = document.createElement('section');
  menu.id = 'menu';
  const open = (shown: boolean) => {
    menu.hidden = !shown;
  };
  const sound = button('sound', '', () => session.setMuted(!session.muted));
  const follow = () => {
    sound.textContent = session.muted ? text.off : text.on;
    const { top, right, bottom, left } = session.insets;
    document.body.style.padding = `${top}px ${right}px ${bottom}px ${left}px`;
    document.body.style.setProperty('--top', `${top}px`);
    document.body.style.setProperty('--left', `${left}px`);
  };
  menu.append(
    button('close', text.close, () => open(false)),
    sound,
    button('leave', text.leave, () => session.leave()),
  );
  open(false);
  document.body.append(
    button('break', text.menu, () => open(true)),
    menu,
  );
  session.onSettings(follow);
  follow();
  session.onBack(() => {
    if (!menu.hidden) return false;
    open(true);
    return true;
  });
}
