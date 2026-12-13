// What runs while the game loads, before `init` (packet K5a, H14). It resolves at once in K5a; K5b fills it with the
// pull before play (save sync §7, rule 6). The session waits for it at most `PULL_BEFORE_INIT_MS`.

export type BeforeInit = (gameId: string) => Promise<void>;

export const beforeInit: BeforeInit = async () => {};
