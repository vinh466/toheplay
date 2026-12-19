// The install card on the shelf (look §6, REQ-PLAY-007): one of three, chosen once on load; the install card can come
// later, when the browser offers its prompt. Its buttons are quiet: on the shelf, brand is for Chơi (look §7, item 4).
// Copy: docs/architecture/look.md §6.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import {
  browserFacts,
  type InstallCard as Card,
  chooseInstallCard,
  closeInstallCard,
  installPrompt,
} from '../install.ts';

const TITLE = 'Cài Tò He';
const LINE = 'Mở thẳng từ màn hình chính, như một app.';
const COPIED_MS = 2_000;

export function InstallCard() {
  const [closed, setClosed] = useState(false);
  // The prompt may arrive after load: the choice is made again when it does.
  const prompt = useSyncExternalStore(installPrompt.subscribe, installPrompt.current);
  const [facts] = useState(browserFacts);
  const card: Card = closed ? 'none' : chooseInstallCard({ ...facts, promptReady: prompt !== undefined });
  const close = () => {
    closeInstallCard();
    setClosed(true);
  };

  switch (card) {
    case 'none':
      return null;
    case 'install':
      return (
        <section className="install" aria-labelledby="install-title">
          <h2 id="install-title">{TITLE}</h2>
          <p>{LINE}</p>
          <div className="install-actions">
            <button type="button" onClick={() => void installPrompt.use()}>
              Cài về máy
            </button>
            <button type="button" onClick={close}>
              Để sau
            </button>
          </div>
        </section>
      );
    case 'iphone':
      return <IphoneCard close={close} />;
    case 'in-app':
      return <InAppCard />;
  }
}

function IphoneCard({ close }: { close: () => void }) {
  const sheet = useRef<HTMLDialogElement>(null);
  return (
    <section className="install" aria-labelledby="install-title">
      <h2 id="install-title">{TITLE}</h2>
      <p>{LINE}</p>
      <div className="install-actions">
        <button type="button" onClick={() => sheet.current?.showModal()}>
          Xem cách cài
        </button>
        <button type="button" onClick={close}>
          Để sau
        </button>
      </div>
      <dialog ref={sheet} className="sheet" aria-labelledby="install-steps-title">
        <h2 id="install-steps-title">{TITLE}</h2>
        <ol>
          <li>
            Bấm nút “Chia sẻ” của Safari: ô vuông có mũi tên chỉ lên, ở thanh dưới hoặc thanh trên tuỳ máy. Chưa thấy
            thì bấm ⋯ trước.
          </li>
          <li>Chọn “Thêm vào Màn hình chính”. Kéo danh sách xuống nếu chưa thấy.</li>
          <li>Bật “Mở dưới dạng ứng dụng web”, rồi bấm “Thêm”.</li>
        </ol>
        <p className="sheet-note">
          App trên màn hình chính không thấy những gì đã chơi bên Safari. Mở app rồi đăng nhập Google một lần nữa.
        </p>
        <button
          type="button"
          className="tohe-primary"
          onClick={() => {
            sheet.current?.close();
            close();
          }}
        >
          Đã hiểu
        </button>
      </dialog>
    </section>
  );
}

/**
 * The in-app card alone, for `/play/join` (Q-030): a player who opens an invite inside Zalo or Facebook sees it before
 * signing in, since Google may refuse an embedded browser. `link` is what **Chép link** copies.
 */
export function InAppNotice({ link }: { link: string }) {
  const [facts] = useState(browserFacts);
  return chooseInstallCard(facts) === 'in-app' ? <InAppCard link={link} /> : null;
}

function InAppCard({ link = location.href }: { link?: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      // The browser refused: the player can still copy it from the ⋯ menu.
    }
  };
  return (
    <section className="install" aria-labelledby="install-title">
      <h2 id="install-title">Mở bằng trình duyệt</h2>
      <p>Bấm ⋯ ở góc trên, chọn mở bằng trình duyệt. Hoặc chép link rồi dán vào Chrome hay Safari.</p>
      <div className="install-actions">
        <button type="button" onClick={() => void copy()} aria-live="polite">
          {copied ? 'Đã chép' : 'Chép link'}
        </button>
      </div>
    </section>
  );
}
