#!/usr/bin/env bash
# The cluster check (packet K9b; ADR-0005: the chart is tested "on a throwaway k3d/kind cluster"): the release's chart on
# a k3d cluster of its own, with k3s's Traefik as in prod, a PostgreSQL in prod's shape, the mock sign-in provider in
# place of Google (ADR-0012 §8), and NetworkPolicy on. It proves
# M0's last point: the migration Job runs, `/api/health/ready` answers 200 through the Ingress, and the Play hub's
# end-to-end suite (apps/play/e2e, sync and CSP) passes against the installed stack in Chromium.
#
#   pnpm cluster                        build the three images, then run the check
#   deploy/cluster/run.sh --no-build    use the images already built under the names `deploy/release.sh images` prints
#
# Needs docker, git, node, pnpm (after `pnpm install`), openssl, curl, and Playwright's Chromium. k3d, kubectl and helm
# are fetched at pinned versions, checked by SHA-256, into the run's own folder; nothing is installed and nothing needs
# sudo. Linux on x86-64 only.
#
# Safety: the run never reads or writes ~/.kube/config or any kube context but its own: KUBECONFIG, Helm's folders and
# kubectl's cache all live in the run's folder, and k3d writes no default kubeconfig. The cluster is named
# `toheplay-check-<random>`; its API and its load balancer listen on free ports of 127.0.0.1 (never 80, 443 or 5432).
# The cluster, the run's folder and every background process are removed on exit, on failure too. Images are imported
# into the cluster, never pushed.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$root"

build=1
case "${1:-}" in
  "") ;;
  --no-build) build=0 ;;
  *)
    echo "usage: deploy/cluster/run.sh [--no-build]" >&2
    exit 2
    ;;
esac

# Pinned tools. kubectl matches k3d's default k3s, which K3S_IMAGE names explicitly.
K3D_VERSION=v5.9.0
K3D_SHA256=06d8f25bc3a971c4eb29e0ff08429b180402db0f4dec838c9eac427e296800a0
K3S_IMAGE=rancher/k3s:v1.35.5-k3s1
KUBECTL_VERSION=v1.35.5
KUBECTL_SHA256=90f75ea6ecc9ea5633262e1c0b83a40560003b30fc94a04cb099404fcef0c224
HELM_VERSION=v4.2.3
HELM_SHA256=e9b88b4ee95b18c706839c28d3a0220e5bc470e9cd9262410c90793c45ff8b7c

host=toheplay.localhost
release=toheplay
namespace=toheplay

log() {
  echo "cluster: $*"
}

fail() {
  echo "cluster: FAIL $*" >&2
  exit 1
}

[[ "$(uname -s)/$(uname -m)" == Linux/x86_64 ]] || fail "runs on Linux x86-64 only"

work="$(mktemp -d "${TMPDIR:-/tmp}/toheplay-cluster-XXXXXX")"
cluster="toheplay-check-$(od -An -N4 -tx1 /dev/urandom | tr -d ' \n')"
created=0
background=()

# Everything a tool could read or write lives in the run's folder.
export KUBECONFIG="$work/kubeconfig"
export KUBECACHEDIR="$work/kube-cache"
export HELM_CACHE_HOME="$work/helm/cache" HELM_CONFIG_HOME="$work/helm/config" HELM_DATA_HOME="$work/helm/data"
export PATH="$work/bin:$PATH"
mkdir -p "$work/bin" "$work/k3d-tmp"
: >"$KUBECONFIG"
chmod 600 "$KUBECONFIG"

diagnose() {
  # Only with the cluster's own kubeconfig: an empty one would send kubectl to its default server.
  grep -q "server: https://127.0.0.1:${api_port:-none}" "$KUBECONFIG" 2>/dev/null || return 0
  echo "cluster: --- diagnostics" >&2
  kubectl get pods,jobs,services,ingresses,networkpolicies -A -o wide >&2 || true
  kubectl get events -A --sort-by=.lastTimestamp 2>/dev/null | tail -n 60 >&2 || true
  local ns pod
  for ns in "$namespace" data idp; do
    for pod in $(kubectl -n "$ns" get pods -o name 2>/dev/null); do
      echo "cluster: --- $ns/$pod" >&2
      kubectl -n "$ns" describe "$pod" 2>/dev/null | tail -n 25 >&2 || true
      kubectl -n "$ns" logs "$pod" --all-containers --tail 80 >&2 || true
    done
  done
  echo "cluster: --- traefik" >&2
  kubectl -n kube-system logs deploy/traefik --tail 40 >&2 || true
  helm -n "$namespace" status "$release" >&2 || true
}

cleanup() {
  local status=$?
  set +e
  local pid
  for pid in "${background[@]}"; do kill "$pid" 2>/dev/null; done
  if ((created)); then
    if ((status != 0)); then diagnose; fi
    log "deleting the cluster $cluster"
    k3d cluster delete "$cluster" >/dev/null 2>&1 || echo "cluster: could not delete $cluster: run 'k3d cluster delete $cluster'" >&2
  fi
  rm -rf "$work"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM

fetch() {
  local url="$1" sha256="$2" file="$3"
  curl -fsSL --retry 3 -o "$file" "$url"
  echo "$sha256  $file" | sha256sum --check --quiet - || fail "$url does not match its pinned SHA-256"
}

# So many free ports on one line, no two alike: each is held until the last is found.
free_ports() {
  node -e "
    const { createServer } = require('node:net');
    const all = Array.from({ length: Number(process.argv[1]) }, () => createServer().listen(0, '127.0.0.1'));
    Promise.all(all.map((one) => new Promise((resolve) => one.once('listening', resolve)))).then(() => {
      console.log(all.map((one) => one.address().port).join(' '));
      for (const one of all) one.close();
    });" "$1"
}

# k3d with its scratch files (such as a hosts file it leaves behind) in the run's folder.
k3d() {
  TMPDIR="$work/k3d-tmp" command k3d "$@"
}

random_hex() {
  od -An -N"$1" -tx1 /dev/urandom | tr -d ' \n'
}

log "the run's folder: $work"
log "fetching k3d $K3D_VERSION, kubectl $KUBECTL_VERSION and helm $HELM_VERSION"
fetch "https://github.com/k3d-io/k3d/releases/download/$K3D_VERSION/k3d-linux-amd64" "$K3D_SHA256" "$work/bin/k3d"
fetch "https://dl.k8s.io/release/$KUBECTL_VERSION/bin/linux/amd64/kubectl" "$KUBECTL_SHA256" "$work/bin/kubectl"
fetch "https://get.helm.sh/helm-$HELM_VERSION-linux-amd64.tar.gz" "$HELM_SHA256" "$work/helm.tar.gz"
tar -xzf "$work/helm.tar.gz" -C "$work" linux-amd64/helm
mv "$work/linux-amd64/helm" "$work/bin/helm"
chmod +x "$work/bin/k3d" "$work/bin/kubectl" "$work/bin/helm"

# The images, under the names the packaged chart gives them.
version="$(deploy/release.sh version)"
mapfile -t images < <(deploy/release.sh images)
components=(api web games)
for i in "${!components[@]}"; do
  if ((build)); then
    log "building ${images[$i]}"
    docker build -q -f "deploy/docker/${components[$i]}.Dockerfile" -t "${images[$i]}" . >/dev/null
  else
    docker image inspect "${images[$i]}" >/dev/null 2>&1 || fail "${images[$i]} is not built (run without --no-build)"
  fi
done
postgres_image="$(sed -n 's/^[[:space:]]*image:[[:space:]]*["'\'']\{0,1\}\(postgres:[^"'\''[:space:]]*\).*$/\1/p' deploy/compose/compose.yaml)"
[[ "$postgres_image" =~ ^postgres:[^[:space:]]+$ ]] || fail "expected one postgres image in deploy/compose/compose.yaml"
docker image inspect "$postgres_image" >/dev/null 2>&1 || docker pull -q "$postgres_image" >/dev/null
idp_image="$(sed -n 's/^[[:space:]]*image:[[:space:]]*["'\'']\{0,1\}\(ghcr\.io\/navikt\/mock-oauth2-server:[^"'\''[:space:]]*\).*$/\1/p' deploy/compose/compose.yaml)"
[[ "$idp_image" =~ ^ghcr\.io/navikt/mock-oauth2-server:[^[:space:]]+$ ]] || fail "expected one mock provider image in deploy/compose/compose.yaml"
docker image inspect "$idp_image" >/dev/null 2>&1 || docker pull -q "$idp_image" >/dev/null
docker image inspect "$K3S_IMAGE" >/dev/null 2>&1 || docker pull -q "$K3S_IMAGE" >/dev/null

# The cluster: one server, k3s's Traefik, the API and the load balancer on free loopback ports.
ports="$(free_ports 2)"
read -r api_port edge_port <<<"$ports"
k3d cluster get "$cluster" >/dev/null 2>&1 && fail "a cluster $cluster exists already"
log "creating the cluster $cluster (API 127.0.0.1:$api_port, HTTPS 127.0.0.1:$edge_port)"
created=1
k3d cluster create "$cluster" \
  --image "$K3S_IMAGE" \
  --kubeconfig-update-default=false \
  --kubeconfig-switch-context=false \
  --api-port "127.0.0.1:$api_port" \
  --port "127.0.0.1:$edge_port:443@loadbalancer" \
  --wait --timeout 180s >"$work/k3d-create.log" 2>&1 || {
  cat "$work/k3d-create.log" >&2
  fail "k3d cluster create"
}
# The host's DNS search domains (a VPN's among them) reach the node's /etc/resolv.conf, and from it every pod's; with
# Kubernetes' ndots:5 each in-cluster name is first tried against them, and one whose server is slow made every lookup
# take seconds (the API's database and provider connections timed out). The kubelet reads the file for each new pod,
# so the chart's pods get only the cluster's own search domains. The file is bind-mounted: rewritten, not replaced.
for node in $(docker ps --filter "label=k3d.cluster=$cluster" --filter "label=k3d.role=server" --format '{{.Names}}'); do
  docker exec "$node" sh -c 'grep -v "^search " /etc/resolv.conf >/tmp/resolv.conf; cat /tmp/resolv.conf >/etc/resolv.conf' ||
    fail "could not drop the host's search domains in $node"
done

k3d kubeconfig get "$cluster" >"$KUBECONFIG"
[[ "$(kubectl config current-context)" == "k3d-$cluster" ]] || fail "the kubeconfig does not name k3d-$cluster"
grep -q "server: https://127.0.0.1:$api_port" "$KUBECONFIG" || fail "the kubeconfig does not point at 127.0.0.1:$api_port"

# One archive for linux/amd64 only: with Docker's containerd image store an image is an index that may name other
# platforms and build attestations, which the cluster's import does not take.
log "importing the images"
docker save --platform linux/amd64 --output "$work/images.tar" "${images[@]}" "$postgres_image" "$idp_image"
# The first of the images that the cluster does not have; nothing when it has them all.
missing_image() {
  local imported image
  imported="$(docker exec "k3d-$cluster-server-0" ctr --namespace k8s.io images list --quiet || true)"
  for image in "${images[@]}" "docker.io/library/$postgres_image" "$idp_image"; do
    grep -qxF "$image" <<<"$imported" || {
      echo "$image"
      return
    }
  done
}
# Twice at most: k3s may start again once in its first seconds, which cuts an import short, and k3d calls it a success.
for attempt in 1 2; do
  k3d image import --cluster "$cluster" "$work/images.tar" >"$work/k3d-import.log" 2>&1 || {
    cat "$work/k3d-import.log" >&2
    fail "k3d image import"
  }
  missing="$(missing_image)"
  [[ -n "$missing" ]] || break
  cat "$work/k3d-import.log" >&2
  [[ "$attempt" == 1 ]] || fail "$missing is not in the cluster after the import"
  log "$missing is not in the cluster after the import; importing once more"
  kubectl wait --for=condition=Ready node --all --timeout=60s >/dev/null || fail "the cluster's node is not ready"
done
rm -f "$work/images.tar"

# Secrets from files of the run's own, never from the command line.
(
  umask 077
  random_hex 16 >"$work/postgres-admin"
  random_hex 16 >"$work/postgres-password"
  node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('base64url'))" >"$work/identity-code-key"
  random_hex 16 >"$work/oidc-client-secret"
)

# The sign-in provider, before the release: the API discovers it on the first sign-in.
log "starting the mock sign-in provider ($idp_image)"
kubectl create namespace idp >/dev/null
sed "s|MOCK_IDP_IMAGE|$idp_image|" deploy/cluster/mock-idp.yaml | kubectl apply -f - >/dev/null
kubectl -n idp rollout status deployment/mock-idp --timeout=180s >/dev/null

log "starting PostgreSQL ($postgres_image)"
kubectl create namespace data >/dev/null
kubectl -n data create secret generic postgres-admin --from-file=password="$work/postgres-admin" >/dev/null
sed "s|POSTGRES_IMAGE|$postgres_image|" deploy/cluster/postgres.yaml | kubectl apply -f - >/dev/null
kubectl -n data rollout status deployment/postgres --timeout=180s >/dev/null
for _ in $(seq 1 60); do
  kubectl -n data exec deploy/postgres -- pg_isready -q -h 127.0.0.1 -U postgres && break
  sleep 1
done
kubectl -n data exec deploy/postgres -- pg_isready -h 127.0.0.1 -U postgres
# Prod's role: `tohe`, not a superuser, owns database `tohe` (so it may create schemas), at most 10 connections.
kubectl -n data exec -i deploy/postgres -- psql -q -v ON_ERROR_STOP=1 -U postgres >/dev/null <<SQL
create role tohe login password '$(cat "$work/postgres-password")' connection limit 10;
create database tohe owner tohe;
SQL

# TLS at the edge: a throwaway CA, and one certificate for the players' host and every game's host, one level below
# it (ADR-0010).
log "making a throwaway CA and the certificate of $host and *.$host"
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -subj "/CN=toheplay cluster check CA" \
  -addext basicConstraints=critical,CA:TRUE -addext keyUsage=critical,keyCertSign \
  -keyout "$work/ca.key" -out "$work/ca.pem" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj "/CN=$host" -keyout "$work/tls.key" -out "$work/tls.csr" 2>/dev/null
printf 'subjectAltName=DNS:%s,DNS:*.%s\nextendedKeyUsage=serverAuth\nbasicConstraints=CA:FALSE\n' "$host" "$host" \
  >"$work/tls.ext"
openssl x509 -req -days 1 -in "$work/tls.csr" -CA "$work/ca.pem" -CAkey "$work/ca.key" -CAcreateserial \
  -extfile "$work/tls.ext" -out "$work/tls.pem" 2>/dev/null

kubectl create namespace "$namespace" >/dev/null
kubectl -n "$namespace" create secret generic tohe-secrets \
  --from-file=postgres-password="$work/postgres-password" \
  --from-file=identity-code-key="$work/identity-code-key" \
  --from-file=oidc-client-secret="$work/oidc-client-secret" >/dev/null
kubectl -n "$namespace" create secret tls toheplay-tls --cert="$work/tls.pem" --key="$work/tls.key" >/dev/null

# The chart as a release would publish it.
chart="$(deploy/release.sh package "$work/chart")"
log "installing $(basename "$chart")"

# The Job's log, streamed while it runs: `hook-succeeded` deletes the Job once it is done.
stream_migrate_log() {
  for _ in $(seq 1 1500); do
    if kubectl -n "$namespace" get job "$release-migrate" >/dev/null 2>&1; then
      kubectl -n "$namespace" logs --follow "job/$release-migrate" --pod-running-timeout=180s 2>/dev/null &&
        return 0
    fi
    sleep 0.2
  done
}
stream_migrate_log >"$work/migrate.log" &
background+=($!)
helm install "$release" "$chart" --namespace "$namespace" --values deploy/cluster/values.yaml --wait --timeout 5m
log "the migration Job's log:"
sed 's/^/  migrate | /' "$work/migrate.log"
[[ -s "$work/migrate.log" ]] || log "the Job's log was not caught before the Job was deleted; the query below shows its work"

# What the Job applied: every module's migrations, in that module's own history table, in schemas under `tohe_`
# only (ADR-0011).
log "applied migrations (tohe_identity.kysely_migration, tohe_saves.kysely_migration):"
kubectl -n data exec -i deploy/postgres -- psql -v ON_ERROR_STOP=1 -U postgres -d tohe <<'SQL'
select 'tohe_identity' as schema, name, timestamp from tohe_identity.kysely_migration
union all
select 'tohe_saves', name, timestamp from tohe_saves.kysely_migration
order by schema, name;
SQL
for schema in tohe_identity tohe_saves; do
  count="$(kubectl -n data exec deploy/postgres -- psql -tA -U postgres -d tohe -c "select count(*) from $schema.kysely_migration")"
  ((count > 0)) || fail "no migration of $schema applied"
done
log "the schemas of database tohe, and how many tables each holds:"
kubectl -n data exec -i deploy/postgres -- psql -v ON_ERROR_STOP=1 -U postgres -d tohe <<'SQL'
select n.nspname as schema, count(c.oid) as tables
from pg_namespace n left join pg_class c on c.relnamespace = n.oid and c.relkind in ('r', 'p')
where n.nspname not like 'pg\_%' and n.nspname <> 'information_schema'
group by n.nspname order by n.nspname;
SQL
# Every schema the release made is tohe_<name>; public, which PostgreSQL makes, holds no table.
others="$(kubectl -n data exec deploy/postgres -- psql -tA -U postgres -d tohe -c "
  select n.nspname from pg_namespace n
  where n.nspname not like 'pg\_%' and n.nspname <> 'information_schema' and n.nspname not like 'tohe\_%'
    and (n.nspname <> 'public' or exists (select 1 from pg_class c where c.relnamespace = n.oid))")"
[[ -z "$others" ]] || fail "schemas outside tohe_, or a table in public: $others"

# The edge: k3s installs Traefik itself, after the cluster is up.
log "waiting for Traefik"
for _ in $(seq 1 90); do
  kubectl -n kube-system get deployment traefik >/dev/null 2>&1 && break
  sleep 2
done
kubectl -n kube-system rollout status deployment/traefik --timeout=180s >/dev/null

edge=(--silent --show-error --cacert "$work/ca.pem" --connect-to "$host:443:127.0.0.1:$edge_port")
ready=""
for _ in $(seq 1 60); do
  ready="$(curl "${edge[@]}" --output /dev/null --write-out '%{http_code}' "https://$host/api/health/ready" || true)"
  [[ "$ready" == 200 ]] && break
  sleep 2
done
[[ "$ready" == 200 ]] || fail "GET https://$host/api/health/ready answered $ready through the Ingress, not 200"
log "GET https://$host/api/health/ready through the Ingress: $ready $(curl "${edge[@]}" "https://$host/api/health/ready")"
log "the players' host's Content-Security-Policy on /:"
curl "${edge[@]}" --head "https://$host/" | grep -i '^content-security-policy:' | sed 's/^/  /'

# The games: each known game on its own host one level below the players' host; a host the chart does not name never
# reaches the games service (ADR-0010, decision 4).
game_status() {
  curl --silent --show-error --cacert "$work/ca.pem" --connect-to "$1:443:127.0.0.1:$edge_port" \
    --output /dev/null --write-out '%{http_code}' "https://$1$2" || true
}
hello_path="/$(node -p "require('./games/hello/game.json').version")/index.html"
game="$(game_status "game-hello.$host" "$hello_path")"
[[ "$game" == 200 ]] || fail "GET https://game-hello.$host$hello_path answered $game through the Ingress, not 200"
log "GET https://game-hello.$host$hello_path through the Ingress: $game"
unlisted="$(game_status "game-nope.$host" "$hello_path")"
[[ "$unlisted" == 404 ]] || fail "GET https://game-nope.$host$hello_path answered $unlisted, not the edge's 404"
log "GET https://game-nope.$host$hello_path, a host no Ingress names: $unlisted"

# The tests' own database connections use the admin role through a port-forward, so the API's 8 stay within tohe's 10.
postgres_port="$(free_ports 1)"
kubectl -n data port-forward --address 127.0.0.1 service/postgres-rw "$postgres_port:5432" >"$work/port-forward.log" 2>&1 &
background+=($!)
for _ in $(seq 1 50); do
  grep -q 'Forwarding from' "$work/port-forward.log" && break
  sleep 0.2
done
grep -q 'Forwarding from' "$work/port-forward.log" || fail "the port-forward to PostgreSQL did not start"

# The browser reaches the provider at the address the API uses, through a port-forward (apps/play/e2e/deployed.ts).
idp_port="$(free_ports 1)"
kubectl -n idp port-forward --address 127.0.0.1 service/mock-idp "$idp_port:8080" >"$work/idp-forward.log" 2>&1 &
background+=($!)
for _ in $(seq 1 50); do
  grep -q 'Forwarding from' "$work/idp-forward.log" && break
  sleep 0.2
done
grep -q 'Forwarding from' "$work/idp-forward.log" || fail "the port-forward to the mock provider did not start"

# The suite imports the workspace's packages, which run from their builds.
log "building the end-to-end suite's workspace packages"
pnpm exec turbo run build --filter='@toheplay/play^...' --output-logs=errors-only >/dev/null
log "running the end-to-end suite against https://$host in Chromium"
TOHE_E2E_BASE_URL="https://$host" \
  TOHE_E2E_CONNECT_TO="127.0.0.1:$edge_port" \
  TOHE_E2E_DATABASE_URL="postgres://postgres:$(cat "$work/postgres-admin")@127.0.0.1:$postgres_port/tohe" \
  TOHE_E2E_IDENTITY_CODE_KEY="$(cat "$work/identity-code-key")" \
  TOHE_E2E_IDP_HOST="mock-idp.idp.svc.cluster.local:8080" \
  TOHE_E2E_IDP_CONNECT_TO="127.0.0.1:$idp_port" \
  pnpm --filter @toheplay/play e2e

log "every check passed on $cluster ($version)"
