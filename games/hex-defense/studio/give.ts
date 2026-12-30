// Gives the maker a file, as a download.
import { el } from '../client/ui/dom.ts';

export const giveFile = (name: string, file: unknown): void => giveText(name, `${JSON.stringify(file, null, 2)}\n`);

export function giveText(name: string, text: string): void {
  const address = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = el('a');
  link.href = address;
  link.download = name;
  link.click();
  // The browser reads it only after the click.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
