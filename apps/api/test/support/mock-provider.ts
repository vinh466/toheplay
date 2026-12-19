// The mock sign-in provider in a throwaway container (ADR-0012 §8), for the tests that run the real code grant through
// openid-client. The image is the one deploy/compose/compose.yaml pins for the dev stack's `idp` service, read from
// that file like startPostgres does. The mock names its issuer after the request's host and path, so the API and the
// "browser" here both reach it at the same http://localhost:<port>/tohe.
import { readFileSync } from 'node:fs';
import { type AddressInfo, connect, createServer, type Socket } from 'node:net';
import { GenericContainer, type StartedTestContainer, Wait } from 'testcontainers';
import { composeFile } from './postgres.ts';

const MOCK_PORT = 8080;

// The `image: ghcr.io/navikt/mock-oauth2-server:<tag>` line of compose.yaml. Throws unless there is exactly one.
export function mockProviderImageOf(composeYaml: string): string {
  const images = [
    ...composeYaml.matchAll(/^\s*image:\s*["']?(ghcr\.io\/navikt\/mock-oauth2-server:[^\s"']+)["']?\s*$/gm),
  ].map((m) => m[1]);
  const [image, ...rest] = images;
  if (image === undefined || rest.length > 0) {
    throw new Error(
      `expected one "image: ghcr.io/navikt/mock-oauth2-server:<tag>" line in compose.yaml, found ${images.length}`,
    );
  }
  return image;
}

export interface MockProvider {
  readonly container: StartedTestContainer;
  // The issuer for the client id `toheplay-test`: http://localhost:<port>/tohe.
  readonly issuer: URL;
}

export async function startMockProvider(): Promise<MockProvider> {
  const image = mockProviderImageOf(readFileSync(composeFile, 'utf8'));
  try {
    const container = await new GenericContainer(image)
      .withEnvironment({ JSON_CONFIG: '{"interactiveLogin":true}' })
      .withExposedPorts(MOCK_PORT)
      .withWaitStrategy(Wait.forHttp('/tohe/.well-known/openid-configuration', MOCK_PORT))
      .start();
    return { container, issuer: new URL(`http://localhost:${container.getMappedPort(MOCK_PORT)}/tohe`) };
  } catch (error) {
    throw new Error(
      `Integration tests need Docker: could not start ${image} through Testcontainers. ` +
        `Cause: ${error instanceof Error ? error.message : String(error)}`,
      { cause: error },
    );
  }
}

// What a person does on the mock's login form: types a username, which becomes the subject, and submits. Answers the
// query of the redirect back to /play/auth, without `?`.
export async function loginAtMock(authorizationUrl: string, subject: string): Promise<string> {
  const form = await fetch(authorizationUrl);
  if (form.status !== 200) throw new Error(`the mock's login form answered ${form.status}`);
  await form.text();
  const submitted = await fetch(authorizationUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ username: subject, claims: '' }).toString(),
    redirect: 'manual',
  });
  const location = submitted.headers.get('location');
  if (submitted.status !== 302 || location === null) {
    throw new Error(`the mock's login answered ${submitted.status} without a redirect`);
  }
  return new URL(location).search.slice(1);
}

export interface SwitchableProxy {
  readonly port: number;
  // While down, every connection is closed at once, as an unreachable provider's would be.
  up: boolean;
  close(): Promise<void>;
}

// A TCP proxy on 127.0.0.1 in front of the mock, to take the provider away and bring it back on the same address.
export async function startSwitchableProxy(targetPort: number): Promise<SwitchableProxy> {
  const sockets = new Set<Socket>();
  const state = { up: true };
  const track = (socket: Socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  };
  const server = createServer((socket) => {
    track(socket);
    if (!state.up) {
      socket.destroy();
      return;
    }
    const upstream = connect(targetPort, '127.0.0.1');
    track(upstream);
    socket.on('error', () => upstream.destroy());
    upstream.on('error', () => socket.destroy());
    socket.pipe(upstream).pipe(socket);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    port: (server.address() as AddressInfo).port,
    get up() {
      return state.up;
    },
    set up(value: boolean) {
      state.up = value;
      // Connections kept alive from before go too.
      if (!value) for (const socket of sockets) socket.destroy();
    },
    close: () =>
      new Promise((resolve) => {
        for (const socket of sockets) socket.destroy();
        server.close(() => resolve());
      }),
  };
}
