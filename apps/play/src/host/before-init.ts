// What runs while the game loads, before `init` (packet K5a, H14). K5b's sync engine fills it with the pull before play
// (save sync §7, rule 6; `src/sync/runtime.ts`). The session waits for it at most `PULL_BEFORE_INIT_MS`.

export type BeforeInit = (gameId: string) => Promise<void>;
