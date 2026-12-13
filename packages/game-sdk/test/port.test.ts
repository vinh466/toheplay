import { describe, expect, it, vi } from 'vitest';
import { browserPort, hubOriginFromHash, type PortWindow } from '../src/index.ts';

const hub = 'https://toheplay.localhost:8443';

describe('hubOriginFromHash', () => {
  it.each([
    [`#hub=${hub}`, hub],
    [`#hub=${encodeURIComponent(hub)}`, hub],
    ['#hub=https://toheplay.vn', 'https://toheplay.vn'],
    ['#other=1&hub=http://localhost:7300', 'http://localhost:7300'],
  ])('reads %s', (hash, origin) => {
    expect(hubOriginFromHash(hash)).toBe(origin);
  });

  it.each([
    [''],
    ['#'],
    ['#hub='],
    ['#hub=null'],
    ['#hub=javascript:alert(1)'],
    [`#hub=${hub}/play`],
    [`#hub=${hub}/`],
    ['#hub=data:text/html,x'],
  ])('refuses %j', (hash) => {
    expect(hubOriginFromHash(hash)).toBeUndefined();
  });
});

describe('browserPort', () => {
  function fakeWindow(hash: string) {
    const target = new EventTarget();
    const parent = { postMessage: vi.fn() };
    const win = Object.assign(target, { location: { hash }, parent }) as unknown as PortWindow;
    const dispatch = (data: unknown, origin: string, source: unknown, ports: unknown[] = []) =>
      target.dispatchEvent(Object.assign(new Event('message'), { data, origin, source, ports }));
    return { win, parent, dispatch };
  }

  it('posts only to the hub origin', () => {
    const { win, parent } = fakeWindow(`#hub=${hub}`);
    browserPort(win).post({ tohe: true, type: 'ready' });
    expect(parent.postMessage).toHaveBeenCalledWith({ tohe: true, type: 'ready' }, hub);
  });

  it('hears only window.parent at the hub origin, until it stops', () => {
    const { win, parent, dispatch } = fakeWindow(`#hub=${hub}`);
    const heard: unknown[] = [];
    const stop = browserPort(win).onMessage((data) => heard.push(data));
    dispatch('from parent', hub, parent);
    dispatch('wrong origin', 'https://evil.example', parent);
    dispatch('opaque origin', 'null', parent);
    dispatch('wrong source', hub, {});
    stop();
    dispatch('after stop', hub, parent);
    expect(heard).toEqual(['from parent']);
  });

  it('hands over the ports transferred with a message', () => {
    const { win, parent, dispatch } = fakeWindow(`#hub=${hub}`);
    const heard: [unknown, readonly unknown[]][] = [];
    browserPort(win).onMessage((data, ports) => heard.push([data, ports]));
    const { port2 } = new MessageChannel();
    dispatch('init', hub, parent, [port2]);
    dispatch('no port', hub, parent);
    expect(heard).toEqual([
      ['init', [port2]],
      ['no port', []],
    ]);
    port2.close();
  });

  it('throws no-hub without a hub origin in the fragment', () => {
    expect(() => browserPort(fakeWindow('').win)).toThrow(expect.objectContaining({ code: 'no-hub' }));
  });
});
