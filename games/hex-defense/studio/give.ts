// Gives the maker a file, as a download.
import { el } from '../client/ui/dom.ts';

export function giveFile(name: string, file: unknown): void {
  const address = URL.createObjectURL(new Blob([`${JSON.stringify(file, null, 2)}\n`], { type: 'application/json' }));
  const link = el('a');
  link.href = address;
  link.download = name;
  link.click();
  // The browser reads it only after the click.
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
}
