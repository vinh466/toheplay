// Shows its children only after `ms`: a wait shorter than that shows nothing, a longer one a line (look §5).
import { type ReactNode, useEffect, useState } from 'react';

export const LOADING_DELAY_MS = 300;

export function Delayed({ ms = LOADING_DELAY_MS, children }: { ms?: number; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShown(true), ms);
    return () => clearTimeout(timer);
  }, [ms]);
  return shown ? children : null;
}

/** A centred line while something loads. */
export function Waiting({ text, ms }: { text: string; ms?: number }) {
  return (
    <Delayed {...(ms === undefined ? {} : { ms })}>
      <p className="waiting" role="status">
        {text}
      </p>
    </Delayed>
  );
}
