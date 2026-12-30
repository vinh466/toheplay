# Lessons learned

Append-only. Each lesson: date, what happened, the lesson, and a link to its evidence (a plan log, an incident, an
ADR). Do not rewrite an old lesson; add a new one that refers to it.

v1's lessons are in [v1 PRD §21](../archive/v1/tohe-PRD.md#21-lessons-learned). Read them before redesigning the same
area; they are not copied here.

## Rebuild

- **2026-12-07. Drift is designed out, not audited out.** v1's specs carried status tags and a status table that
  contradicted the ADRs (v1 PRD §22.8), and an owner decision on UAT never reached the spec (§22.3). The rebuild keeps
  status only in `plans/`, records owner decisions in the change that acts on them, and checks IDs and links in CI.
  Evidence: ADR-0001.
- **2026-12-07. A worker is pinned to the worktree its master stands in.** The K2 builder was told to work in another
  worktree; once the master entered a third one, every command of the worker was refused, twice, and `EnterWorktree`
  could not move it. Spawn a worker that must run beside the master's own work with `isolation: worktree` and have it
  fetch its packet branch, or keep the master in the worker's worktree until it reports. Evidence:
  [M0 log](plans/m0-walking-skeleton/log.md), K2.
- **2026-12-13. A default for a fact someone else owns is a guess; look it up first.** Q-022 defaulted dev to the
  newest Postgres major (19) while prod already ran 18.7 with a 10-connection limit, written down in the infra repo all
  along. The API would have opened 14 connections. Before defaulting on prod's shape, read the infra repo. Evidence:
  [M0 log](plans/m0-walking-skeleton/log.md), 2026-12-13.
- **2026-12-13. A local `pnpm` writes `@pnpm/exe` into the lockfile.** On the owner's machine, `pnpm -v`,
  `pnpm install --frozen-lockfile` and `pnpm verify` each added `@pnpm/exe` entries under `packageManagerDependencies`,
  with the standalone `pnpm` and with Node 26's own. CI does not. Before committing, check `git diff pnpm-lock.yaml`
  for `@pnpm/exe`: revert the file, or remove only those entries when the change also holds a real dependency.
  Evidence: [M0 log](plans/m0-walking-skeleton/log.md), 2026-12-13 (K10).
- **2026-12-19. A k3d cluster inherits the host's DNS search domains.** The cluster check's sign-ins timed out: every
  in-cluster lookup took 4 s, because the node's `/etc/resolv.conf` carried the development host's search domains (a
  VPN's among them), and with Kubernetes' `ndots:5` each name was first tried against a server that answered
  SERVFAIL after 2 s. Long-lived database connections had hidden it until the API opened new ones per request. When
  a cluster test times out on the network, time a lookup from inside the pod before suspecting the code; `run.sh`
  now drops the host's search domains. Evidence: [P3 log](plans/p3-mvp/log.md), 2026-12-19 (identity-oidc).
- **2026-12-27. A busy machine fails browser tests that are fine.** Three false failures in one evening, on the commit CI
  had passed. Two E2E suites started together in one checkout: the second stopped on Vite's build lock. A suite whose
  containers start or stop while Chromium loads a page anywhere on the machine gives it `ERR_NETWORK_CHANGED`: Docker
  changes the host's network. And with another repository's CI runner on the same machine (load above 100 on 24 cores),
  Playwright's default of 12 workers made nearly every WebKit test time out; 4 workers passed them all. Before believing
  a local browser failure, look at the load, run one suite at a time, and lower `--workers`. Evidence:
  [P3 log](plans/p3-mvp/log.md), 2026-12-27.
- **2026-12-28. Measure the cause before building the cure.** The lesson above blamed our own test containers for
  Chromium's `ERR_NETWORK_CHANGED`, and the packet planned a lock so that one suite runs at a time. Measured: a page
  loaded 307 times while Testcontainers started and stopped containers, and none failed; while `docker network create`
  and `rm` ran in a loop, most loads failed. Containers join a network that is already there; only a new or removed
  network changes the host's IPv4 addresses: another project's Compose stack, or this one's `pnpm stack:up` and
  `stack:down`, but no test suite. The lock would have cost every run and helped none. Evidence: [P3 log](plans/p3-mvp/log.md), 2026-12-28.
- **2026-12-31. A change of how something is built needs a check of what was built.** Parts of Three.js's shaders were
  left out of the tower defense's build, one of them wrongly: players would have had no land, no towers and no keep.
  636 unit tests, 58 walks through real pages and 22 end-to-end tests were green. The walks build their pages another
  way; the end-to-end tests use the real build, but a shader that does not compile stops nothing and only writes to the
  console, which nobody read. A second reader opened the built game and looked at it. Since then every end-to-end test
  fails when something could not be drawn. Evidence: [`td-apart`](plans/p3-mvp/packets/td-apart.md), 2026-12-31.
- **2026-12-31. A longer wait in a test hides what it does not explain.** One line of build configuration put everything
  before the first picture into one file, to save bytes. A module in it waited at its top level for one that imports
  from that same file, so each start of the built tower defense stood still for 1.5 s, until a time limit let it on. The
  end-to-end tests in WebKit went over their 5 s on GitHub's machines. The trace showed all files there and nothing
  happening for seconds; the master called it a cold machine and gave the tests 20 s. A second reader timed the start of
  the built game against the one before and found it. With the fault mended 5 s are enough, on the same machines. So
  before a wait is made longer: what happens in that time, and did it happen before the change? And who measures the
  size of what loads first also measures when the first picture stands, against `main`. Evidence:
  [`td-numbers`](plans/p3-mvp/packets/td-numbers.md), 2026-12-31.
