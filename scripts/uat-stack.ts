// The stack of uat as it stands on this machine (packet uat-stack): its containers, and its folder of keys and
// releases. Used by scripts/uat.ts. Every call names the project, and none passes --remove-orphans or prunes: Docker
// is shared here.
import { spawnSync } from 'node:child_process';
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import {
  composeVariables,
  IMAGES,
  type Installed,
  imagesToForget,
  type Keys,
  type Release,
  type Settings,
} from './uat-plan.ts';
import { pagesOf, prove } from './uat-proof.ts';

/** How long the containers may take to be healthy, and then the pages to be right `[A]`. */
const HEALTHY_SECONDS = 120;
const PROOF_SECONDS = 60;

export interface Service {
  readonly name: string;
  readonly image: string;
  readonly status: string;
}

function readJson<T>(file: string): T | undefined {
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as T) : undefined;
}

/** Whole or not at all: a full disk must not leave half a file where a good one was. */
function writeJson(file: string, value: unknown): void {
  const fresh = `${file}.new`;
  writeFileSync(fresh, `${JSON.stringify(value, null, 2)}\n`, { mode: 0o600 });
  renameSync(fresh, file);
}

/** Nothing of the caller's shell or folder may name another compose file, or turn a profile on. */
const APART = {
  cwd: '/',
  env: Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('COMPOSE_'))),
};

/** What docker prints. Its complaint is the error's message. */
function docker(...args: string[]): string {
  const { status, stdout, stderr, error } = spawnSync('docker', args, { ...APART, encoding: 'utf8' });
  if (error) throw new Error(`cannot run docker: ${error.message}`);
  if (status !== 0) throw new Error(stderr.trim() || `docker ${args[0]} failed`);
  return stdout.trim();
}

const lines = (text: string): string[] => text.split('\n').filter(Boolean);

/** A line of the API's log, without what only machines read. */
function readable(line: string): string {
  try {
    const { msg, module = '', err } = JSON.parse(line) as { msg?: string; module?: string; err?: { message: string } };
    if (!msg) return line;
    return err ? `${msg}: ${err.message}` : `${msg} ${module}`.trimEnd();
  } catch {
    return line;
  }
}

export class UatStack {
  readonly keysFile: string;
  readonly #settings: Settings;
  readonly #installedFile: string;
  readonly #volume: string;

  constructor(settings: Settings) {
    this.#settings = settings;
    this.keysFile = join(settings.folder, 'keys.json');
    this.#installedFile = join(settings.folder, 'installed.json');
    this.#volume = `${settings.project}_database`;
  }

  keys(): Keys | undefined {
    return readJson<Keys>(this.keysFile);
  }

  /** Without this file every account is lost. What is kept goes on (`keysFor`); only what Infisical gives may change. */
  keepKeys(keys: Keys): void {
    if (JSON.stringify(this.keys()) !== JSON.stringify(keys)) writeJson(this.keysFile, keys);
  }

  installed(): Installed | undefined {
    return readJson<Installed>(this.#installedFile);
  }

  keepInstalled(installed: Installed | undefined): void {
    if (installed) writeJson(this.#installedFile, installed);
    else rmSync(this.#installedFile, { force: true });
  }

  /** The compose files, the later one over the earlier. */
  get #files(): string[] {
    return this.#settings.place.isPublic ? ['uat.yaml', 'uat-public.yaml'] : ['uat.yaml'];
  }

  /** A commit's compose files, its door and release.json. */
  #releaseFolder(commit: string): string {
    return join(this.#settings.folder, 'releases', commit);
  }

  release(commit: string): Release | undefined {
    return readJson<Release>(join(this.#releaseFolder(commit), 'release.json'));
  }

  keepRelease(release: Release, composeFolder: string): void {
    const folder = this.#releaseFolder(release.commit);
    mkdirSync(folder, { recursive: true });
    for (const file of [...this.#files, this.#settings.place.isPublic ? 'uat-public.Caddyfile' : 'uat.Caddyfile'])
      copyFileSync(join(composeFolder, file), join(folder, file));
    writeJson(join(folder, 'release.json'), release);
  }

  /** A release that was built already: its images carry the commit's hash, so they are the same. */
  built(commit: string): Release | undefined {
    const names = IMAGES.map((name) => `${this.#settings.project}-${name}:${commit}`);
    const { status } = spawnSync('docker', ['image', 'inspect', ...names], { stdio: 'ignore' });
    return status === 0 ? this.release(commit) : undefined;
  }

  /** Removes the images and files of every commit but these. */
  forgetAllBut(keep: readonly (string | undefined)[]): void {
    for (const name of IMAGES) {
      // The whole name: a filter such as `toheplay-uat-*` would find another project's too.
      const present = lines(
        docker('image', 'ls', '--format', '{{.Repository}}:{{.Tag}}', `${this.#settings.project}-${name}`),
      );
      const old = imagesToForget(present, keep);
      if (old.length > 0) docker('image', 'rm', ...old);
    }
    for (const commit of readdirSync(join(this.#settings.folder, 'releases'))) {
      if (!keep.includes(commit)) rmSync(this.#releaseFolder(commit), { recursive: true });
    }
  }

  services(): Service[] {
    const ours = `label=com.docker.compose.project=${this.#settings.project}`;
    const format = '{{.Label "com.docker.compose.service"}}\t{{.Image}}\t{{.Status}}';
    return lines(docker('ps', '--all', '--filter', ours, '--format', format)).map((line) => {
      const [name = '', image = '', status = ''] = line.split('\t');
      return { name, image, status };
    });
  }

  /** The commit whose API runs. */
  commitUp(): string | undefined {
    return this.services()
      .find(({ name, status }) => name === 'api' && status.startsWith('Up'))
      ?.image.split(':')[1];
  }

  /** Whether the door is open: then the port is ours. */
  isUp(): boolean {
    return this.services().some(({ name, status }) => name === 'edge' && status.startsWith('Up'));
  }

  /** The container of anybody that publishes `port`. */
  holderOf(port: number): string | undefined {
    return lines(docker('ps', '--filter', `publish=${port}`, '--format', '{{.Names}}'))[0];
  }

  hasData(): boolean {
    return lines(docker('volume', 'ls', '--quiet', '--filter', `name=${this.#volume}`)).includes(this.#volume);
  }

  /** `docker compose` with a release's file and variables. */
  #compose(release: Release, keys: Keys, ...args: string[]): void {
    const { project, place } = this.#settings;
    const files = this.#files.flatMap((file) => ['-f', join(this.#releaseFolder(release.commit), file)]);
    const { status, stdout, stderr, error } = spawnSync('docker', ['compose', '-p', project, ...files, ...args], {
      ...APART,
      encoding: 'utf8',
      env: { ...APART.env, ...composeVariables(project, release, keys, place) },
    });
    if (error) throw new Error(`cannot run docker: ${error.message}`);
    if (status !== 0) throw new Error(`${stdout}${stderr}`.trim());
  }

  /** Whether the release's compose file has all it asks for; throws otherwise. */
  check(release: Release, keys: Keys): void {
    this.#compose(release, keys, 'config', '--quiet');
  }

  /** The database, as it is: one that runs is not replaced here, but in the swap, which can be put back. */
  startDatabase(release: Release, keys: Keys): void {
    this.#compose(release, keys, '--progress', 'quiet', 'up', '--detach', '--wait', '--no-recreate', 'db');
  }

  /** The data as it was before `commit` came, kept as long as its release: no way back undoes a migration. */
  copyData(commit: string): void {
    const file = openSync(join(this.#releaseFolder(commit), 'before.dump'), 'w', 0o600);
    const dump = ['pg_dump', '--username', 'postgres', '--format', 'custom', 'tohe'];
    const args = ['compose', '-p', this.#settings.project, 'exec', '-T', 'db', ...dump];
    const { status, stderr } = spawnSync('docker', args, { ...APART, stdio: ['ignore', file, 'pipe'] });
    closeSync(file);
    if (status !== 0) throw new Error(`the data cannot be copied, so nothing was migrated:\n${stderr}`);
  }

  /** The migrations of a release, while the API that is there goes on. */
  migrate(release: Release, keys: Keys): void {
    try {
      this.#compose(release, keys, '--progress', 'quiet', 'run', '--rm', '-T', 'migrate');
    } catch (error) {
      const told = lines((error as Error).message).map(readable);
      throw new Error(`the migrations failed:\n${told.join('\n')}`);
    }
  }

  /** Puts a release in place of what runs and proves it. Throws with what is wrong and the services' last words. */
  async swapTo(release: Release, keys: Keys): Promise<void> {
    let wrong: string[];
    try {
      const wait = ['--wait', '--wait-timeout', String(HEALTHY_SECONDS)];
      this.#compose(release, keys, '--progress', 'quiet', 'up', '--detach', ...wait);
      wrong = await prove(keys.port, pagesOf(release, keys.port, this.#settings.place), PROOF_SECONDS, keys.listen);
    } catch (error) {
      wrong = [(error as Error).message];
    }
    if (wrong.length === 0) return;
    throw new Error([...wrong, ...this.#lastWords()].join('\n'));
  }

  /** The last lines of each service that is not well. */
  #lastWords(): string[] {
    const ill = this.services().filter(({ status }) => !/^Up(?!.*(unhealthy|starting))/.test(status));
    return ill.flatMap(({ name }) => {
      const args = ['compose', '-p', this.#settings.project, 'logs', '--no-color', '--tail', '12', name];
      return lines(spawnSync('docker', args, { ...APART, encoding: 'utf8' }).stdout ?? '');
    });
  }

  /** Removes the containers and the network. The data stays. */
  takeDown(): void {
    docker('compose', '-p', this.#settings.project, 'down');
  }

  /** Removes the data and its keys, once the containers are gone. */
  dropData(): void {
    if (this.hasData()) docker('volume', 'rm', this.#volume);
    rmSync(this.keysFile, { force: true });
  }

  /** Removes every image and file of a stack without data. */
  forgetAll(): void {
    this.forgetAllBut([]);
    rmSync(this.#settings.folder, { recursive: true });
  }

  /** `docker compose` on what runs, on the caller's terminal. */
  attach(...args: string[]): number {
    const all = ['compose', '-p', this.#settings.project, ...args];
    return spawnSync('docker', all, { ...APART, stdio: 'inherit' }).status ?? 1;
  }
}
