import { describe, expect, it } from 'vitest';
import { type BrowserFacts, chooseInstallCard } from '../src/install.ts';

const UA = {
  android:
    'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36',
  iphone:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1',
  iphoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0 Mobile/15E148 Safari/604.1',
  ipadDesktop:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15',
  zalo: 'Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36 Zalo android/12',
  facebookIos:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]',
  firefox: 'Mozilla/5.0 (X11; Linux x86_64; rv:150.0) Gecko/20100101 Firefox/150.0',
};

const facts = (over: Partial<BrowserFacts>): BrowserFacts => ({
  standalone: false,
  closed: false,
  userAgent: UA.android,
  maxTouchPoints: 0,
  promptReady: false,
  ...over,
});

describe('the install card (look §6)', () => {
  it.each([
    ['installed already', facts({ standalone: true, promptReady: true }), 'none'],
    ['closed on this device', facts({ closed: true, userAgent: UA.iphone }), 'none'],
    ['closed, even in an in-app browser', facts({ closed: true, userAgent: UA.zalo }), 'none'],
    ['Zalo, before the prompt', facts({ userAgent: UA.zalo, promptReady: true }), 'in-app'],
    ["Facebook's browser on an iPhone", facts({ userAgent: UA.facebookIos }), 'in-app'],
    ['a browser that offered the prompt', facts({ promptReady: true }), 'install'],
    ['Android Chrome before the prompt', facts({}), 'none'],
    ['Safari on an iPhone', facts({ userAgent: UA.iphone }), 'iphone'],
    ['Chrome on an iPhone', facts({ userAgent: UA.iphoneChrome }), 'none'],
    ['an iPad asking for the desktop site', facts({ userAgent: UA.ipadDesktop, maxTouchPoints: 5 }), 'iphone'],
    ['Safari on a Mac', facts({ userAgent: UA.ipadDesktop }), 'none'],
    ['Firefox on a computer', facts({ userAgent: UA.firefox }), 'none'],
  ] as const)('%s → %s', (_, given, card) => {
    expect(chooseInstallCard(given)).toBe(card);
  });
});
