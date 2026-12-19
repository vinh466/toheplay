#!/usr/bin/env bash
# The release's version, images and chart (ADR-0005; packet K9b, E6). One version names everything a release holds:
# `<x.y.z>-g<sha7>`, where `x.y.z` is `version` in deploy/helm/toheplay/Chart.yaml and `sha7` the first seven
# characters of the commit. The infra repository pins the chart by that version (its `targetRevision`), and the chart's
# images default to the same version (its `appVersion`). The README of the chart, "Releasing", says how to cut one.
#
#   deploy/release.sh version         the version, such as 0.1.0-g1a2b3c4
#   deploy/release.sh images          the three image references the chart names by default, one per line
#   deploy/release.sh github-output   `version=`, `api=`, `web=`, `games=` lines for $GITHUB_OUTPUT
#   deploy/release.sh package <dir>   the chart packaged with that version into <dir>; prints the file
#   deploy/release.sh dry-run         packages the chart and prints what a release would push; pushes nothing
#   deploy/release.sh publish         CI only, on a tag `v<x.y.z>` of a commit on main: pushes the images (already
#                                     loaded, as the `cluster` job tested them) and the chart
#
# Needs git, helm (and docker for `publish`). Never pushes anything outside `publish`.
set -euo pipefail

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
chart_dir="$root/deploy/helm/toheplay"
registry=ghcr.io
# The images' repositories under the registry: the defaults of values.yaml (`image.<c>.repository`). `package` fails
# if the chart names any other image.
image_repository=vinh466/toheplay
chart_repository="oci://$registry/vinh466/charts"
components=(api web games)
# A scratch folder of `dry-run` or `publish`, removed on exit.
scratch=""
trap '[[ -z "$scratch" ]] || rm -rf "$scratch"' EXIT

fail() {
  echo "release: $*" >&2
  exit 1
}

chart_version() {
  local version
  version="$(sed -n 's/^version:[[:space:]]*//p' "$chart_dir/Chart.yaml" | tr -d "\"' ")"
  [[ "$version" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "Chart.yaml's version must be x.y.z, not '$version'"
  echo "$version"
}

sha7() {
  local sha
  sha="$(git -C "$root" rev-parse HEAD)"
  echo "${sha:0:7}"
}

version() {
  echo "$(chart_version)-g$(sha7)"
}

image() {
  echo "$registry/$image_repository-$1:$(version)"
}

images() {
  local component
  for component in "${components[@]}"; do image "$component"; done
}

# The chart with `version` and `appVersion` set to the release's version, checked: rendered with its defaults, it
# names exactly the three images of `images`.
package() {
  local out="$1" release file rendered expected
  release="$(version)"
  mkdir -p "$out"
  helm package "$chart_dir" --version "$release" --app-version "$release" --destination "$out" >/dev/null
  file="$out/toheplay-$release.tgz"
  [[ -f "$file" ]] || fail "helm package made no $file"
  rendered="$(helm template toheplay "$file" --set playersHost=toheplay.example --set knownGames=hello \
    --set database.passwordSecret.name=s --set identity.codeKeySecret.name=s \
    --set identity.oidc.clientId=c --set identity.oidc.clientSecretSecret.name=s |
    sed -n 's/^[[:space:]]*image:[[:space:]]*"\{0,1\}\([^"]*\)"\{0,1\}[[:space:]]*$/\1/p' | sort -u)"
  expected="$(images | sort -u)"
  [[ "$rendered" == "$expected" ]] || fail "the packaged chart names other images:"$'\n'"$rendered"$'\n'"not:"$'\n'"$expected"
  echo "$file"
}

# On a tag: it must be `v<x.y.z>` of Chart.yaml, on a commit of main (needs the full history: fetch-depth 0).
check_tag() {
  local tag="${GITHUB_REF_NAME:-}" expected
  expected="v$(chart_version)"
  [[ "${GITHUB_REF_TYPE:-}" == tag ]] || fail "not a tag run (GITHUB_REF_TYPE=${GITHUB_REF_TYPE:-})"
  [[ "$tag" == "$expected" ]] || fail "the tag $tag does not match Chart.yaml's version: expected $expected"
  git -C "$root" rev-parse --verify --quiet refs/remotes/origin/main >/dev/null ||
    fail "origin/main is not fetched: check out with fetch-depth 0"
  git -C "$root" merge-base --is-ancestor HEAD refs/remotes/origin/main ||
    fail "the tagged commit $(git -C "$root" rev-parse HEAD) is not on main"
  echo "release: the tag $tag matches Chart.yaml and its commit is on main"
}

dry_run() {
  local file component
  scratch="$(mktemp -d "${TMPDIR:-/tmp}/toheplay-release-XXXXXX")"
  if [[ "${GITHUB_REF_TYPE:-}" == tag ]]; then check_tag; fi
  file="$(package "$scratch")"
  echo "release: version $(version) (Chart.yaml $(chart_version), commit $(sha7))"
  echo "release: a release is the tag v$(chart_version) on a commit of main; this run pushes nothing"
  echo "release: the chart, to $chart_repository/toheplay:$(version)"
  helm show chart "$file" | sed 's/^/  /'
  echo "release: the images, each also tagged sha-$(sha7):"
  for component in "${components[@]}"; do
    echo "  $(image "$component")"
    echo "  $registry/$image_repository-$component:sha-$(sha7)"
  done
}

publish() {
  local file component source
  [[ "${GITHUB_ACTIONS:-}" == true ]] || fail "publish runs in CI only, never from a local run"
  check_tag
  for component in "${components[@]}"; do
    source="$(image "$component")"
    docker image inspect "$source" >/dev/null || fail "$source is not loaded"
  done
  scratch="$(mktemp -d "${TMPDIR:-/tmp}/toheplay-release-XXXXXX")"
  file="$(package "$scratch")"
  for component in "${components[@]}"; do
    source="$(image "$component")"
    docker tag "$source" "$registry/$image_repository-$component:sha-$(sha7)"
    docker push "$source"
    docker push "$registry/$image_repository-$component:sha-$(sha7)"
  done
  helm push "$file" "$chart_repository"
  echo "release: published $(version)"
}

case "${1:-}" in
  version) version ;;
  images) images ;;
  github-output)
    echo "version=$(version)"
    for component in "${components[@]}"; do echo "$component=$(image "$component")"; done
    ;;
  package)
    [[ -n "${2:-}" ]] || fail "usage: deploy/release.sh package <dir>"
    package "$2"
    ;;
  dry-run) dry_run ;;
  publish) publish ;;
  *) fail "usage: deploy/release.sh version|images|github-output|package <dir>|dry-run|publish" ;;
esac
