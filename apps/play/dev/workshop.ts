// Everything the dev form builds, and what stands on what (packet dev-form, V3): the shared packages first, on them the
// hub, each game and the API. Nothing is built before somebody asks for it.
import { join } from 'node:path';
import type { Api } from './api.ts';
import { buildGame, buildWithVite, type Files, run } from './build.ts';
import { knownGames, manifestFiles, type SourceGame, sourceGames } from './games.ts';
import { Part, type Standing } from './part.ts';
import { stampOf, stampOfFiles } from './stamp.ts';

/** Right below a package, these are for its tests and its tools. */
const NOT_BUILT = ['test', 'e2e', 'dev', 'scenes', 'conformance'];

export class Workshop {
  readonly hub: Part<Files>;
  readonly api: Part<number>;
  private readonly packages: Part<undefined>;
  private readonly gameParts = new Map<string, Part<Files>>();
  private readonly gamesDir: string;
  private readonly root: string;
  private readonly tell: (standing: Standing, ms: number) => void;

  constructor(root: string, api: Api, tell: (standing: Standing, ms: number) => void) {
    this.root = root;
    this.tell = tell;
    this.gamesDir = join(root, 'games');
    const packagesDir = join(root, 'packages');
    const stampOfPackages = () => stampOf(packagesDir);
    this.packages = new Part({
      id: 'packages',
      stamp: stampOfPackages,
      make: async () => {
        const turbo = join(root, 'node_modules/.bin/turbo');
        const args = ['run', 'build', '--filter=./packages/*', '--output-logs=errors-only'];
        await run(turbo, args, { cwd: root, root });
        return undefined;
      },
      tell,
    });
    /** With what they stand on. A package that does not build leaves its last build, and they stand on that. */
    const on = (stamp: () => string) => () => `${this.packages.standing.build}\n${stamp()}`;
    // The hub's build reads every manifest, and the API which games there are.
    const manifests = () => stampOfFiles(manifestFiles(this.gamesDir));
    this.hub = new Part({
      id: 'hub',
      stamp: on(() => `${stampOf(join(root, 'apps/play'), NOT_BUILT)}\n${manifests()}`),
      make: () => buildWithVite(join(root, 'apps/play/vite.config.ts'), root),
      tell,
    });
    this.api = new Part({
      id: 'api',
      stamp: on(() => `${stampOf(join(root, 'apps/api/src'))}\n${manifests()}`),
      make: async () => {
        await api.renew({ TOHE_KNOWN_GAMES: knownGames(this.games()) });
        return api.port as number;
      },
      tell,
    });
  }

  games(): SourceGame[] {
    return sourceGames(this.gamesDir);
  }

  game(id: string): Part<Files> | undefined {
    const known = this.gameParts.get(id);
    if (known) return known;
    const game = this.games().find(({ manifest }) => manifest.id === id);
    if (!game) return undefined;
    const part = new Part({
      id,
      stamp: () => `${this.packages.standing.build}\n${stampOf(game.folder, NOT_BUILT)}`,
      make: () => buildGame(game.folder, this.root),
      tell: this.tell,
    });
    this.gameParts.set(id, part);
    return part;
  }

  /** Builds what is out of date of these, and what they stand on. */
  async fresh(...parts: readonly (Part<unknown> | undefined)[]): Promise<Standing[]> {
    const packages = await this.packages.fresh();
    const standings = await Promise.all(parts.filter((part) => part !== undefined).map((part) => part.fresh()));
    return packages.error ? [packages, ...standings] : standings;
  }

  /** What a page at this path is made of. */
  at(path: string): Promise<Standing[]> {
    const id = /^\/play\/([a-z0-9-]+)$/.exec(path)?.[1];
    return this.fresh(this.hub, this.api, id === undefined ? undefined : this.game(id));
  }
}
