// Generated from apps/api/openapi.json by scripts/generate.ts. Do not edit; regenerate with
// `pnpm --filter @toheplay/api-client generate`. test/generated-file.test.ts fails while this file is stale.

/** The schemas of `components.schemas`, by name. */
export interface Schemas {
  readonly Avatar:
    | 'avatar-1'
    | 'avatar-2'
    | 'avatar-3'
    | 'avatar-4'
    | 'avatar-5'
    | 'avatar-6'
    | 'avatar-7'
    | 'avatar-8';
  readonly CheckUsername: {
    readonly code: string;
    readonly username: string;
  };
  readonly DeleteMe: {
    readonly username: string;
  };
  readonly Empty: Record<string, never>;
  readonly Error: {
    readonly error: string;
  };
  readonly FinishSignIn: {
    readonly query: string;
    readonly invite?: {
      readonly code: string;
      readonly username: string;
      readonly avatar?: Schemas['Avatar'];
    };
  };
  readonly HealthOk: {
    readonly status: 'ok';
  };
  readonly HealthUnavailable: {
    readonly status: 'unavailable';
  };
  readonly Invite: {
    readonly code: string;
    readonly expiresAt: string;
    readonly uses: number;
  };
  readonly Me: {
    readonly profileId: string;
    readonly username: string;
    readonly avatar: string;
    readonly canInvite: boolean;
  };
  readonly NewInvite: {
    readonly uses?: number;
  };
  readonly PushSave: {
    readonly baseRevision: number | null;
    readonly data?: unknown;
  };
  readonly Save: {
    readonly gameId: string;
    readonly revision: number;
    readonly updatedAt: string;
    readonly bytes: number;
    readonly data?: unknown;
  };
  readonly SaveConflict: {
    readonly error: 'conflict';
    readonly revision: number | null;
    readonly updatedAt: string | null;
  };
  readonly SaveList: {
    readonly saves: readonly Schemas['SaveSummary'][];
  };
  readonly SavePushed: {
    readonly revision: number;
    readonly updatedAt: string;
  };
  readonly SaveSummary: {
    readonly gameId: string;
    readonly revision: number;
    readonly updatedAt: string;
    readonly bytes: number;
  };
  readonly SignInStarted: {
    readonly url: string;
  };
  readonly SignedIn: {
    readonly profileId: string;
    readonly username: string;
    readonly avatar: string;
    readonly created: boolean;
  };
  readonly TryLater: {
    readonly error: 'try_later';
    readonly retryAfter: number;
  };
  readonly UsernameAvailability: {
    readonly available: boolean;
  };
}

/** Every operation, as `<METHOD> <path>`: its path parameters, its JSON body and its answers by status. */
export interface Operations {
  readonly 'GET /api/health': {
    readonly responses: {
      readonly 200: Schemas['HealthOk'];
    };
  };
  readonly 'GET /api/health/ready': {
    readonly responses: {
      readonly 200: Schemas['HealthOk'];
      readonly 503: Schemas['HealthUnavailable'];
    };
  };
  readonly 'POST /api/identity/invites': {
    readonly body: Schemas['NewInvite'];
    readonly responses: {
      readonly 201: Schemas['Invite'];
      readonly 400: Schemas['Error'];
      readonly 403: Schemas['Error'];
      readonly 404: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 429: Schemas['TryLater'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'GET /api/identity/me': {
    readonly responses: {
      readonly 200: Schemas['Me'];
      readonly 404: Schemas['Error'];
    };
  };
  readonly 'POST /api/identity/me/delete': {
    readonly body: Schemas['DeleteMe'];
    readonly responses: {
      readonly 204: undefined;
      readonly 400: Schemas['Error'];
      readonly 403: Schemas['Error'];
      readonly 404: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'POST /api/identity/me/sign-out': {
    readonly body: Schemas['Empty'];
    readonly responses: {
      readonly 204: undefined;
      readonly 403: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'POST /api/identity/sign-in/finish': {
    readonly body: Schemas['FinishSignIn'];
    readonly responses: {
      readonly 200: Schemas['SignedIn'];
      readonly 201: Schemas['SignedIn'];
      readonly 400: Schemas['Error'];
      readonly 403: Schemas['Error'];
      readonly 409: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 429: Schemas['TryLater'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'POST /api/identity/sign-in/start': {
    readonly body: Schemas['Empty'];
    readonly responses: {
      readonly 200: Schemas['SignInStarted'];
      readonly 403: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'POST /api/identity/usernames/check': {
    readonly body: Schemas['CheckUsername'];
    readonly responses: {
      readonly 200: Schemas['UsernameAvailability'];
      readonly 400: Schemas['Error'];
      readonly 403: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 429: Schemas['TryLater'];
      readonly 503: Schemas['Error'];
    };
  };
  readonly 'GET /api/saves/{profileId}': {
    readonly params: {
      readonly profileId: string;
    };
    readonly responses: {
      readonly 200: Schemas['SaveList'];
      readonly 400: Schemas['Error'];
      readonly 404: Schemas['Error'];
    };
  };
  readonly 'GET /api/saves/{profileId}/{gameId}': {
    readonly params: {
      readonly profileId: string;
      readonly gameId: string;
    };
    readonly responses: {
      readonly 200: Schemas['Save'];
      readonly 400: Schemas['Error'];
      readonly 404: Schemas['Error'];
    };
  };
  readonly 'POST /api/saves/{profileId}/{gameId}': {
    readonly params: {
      readonly profileId: string;
      readonly gameId: string;
    };
    readonly body: Schemas['PushSave'];
    readonly responses: {
      readonly 200: Schemas['SavePushed'];
      readonly 400: Schemas['Error'];
      readonly 403: Schemas['Error'];
      readonly 404: Schemas['Error'];
      readonly 409: Schemas['SaveConflict'];
      readonly 411: Schemas['Error'];
      readonly 413: Schemas['Error'];
      readonly 429: Schemas['TryLater'];
      readonly 503: Schemas['Error'];
    };
  };
}
