#!/bin/sh
# The `web` image's start (packet K9c, C5; ADR-0010, decision 5). TOHE_GAME_ORIGINS names the origins the players'
# host may frame, space-separated, such as `https://game-hello.toheplay.io.vn`; the chart sets it from `knownGames`.
# This script refuses to start without it, or with anything but https origins, or http ones under .localhost (ADR-0020
# §5) (a wildcard, a path, a quote or a `;` would change the policy), then runs Caddy, which reads it once into the Content-Security-Policy's frame-src, and its
# img-src for the games' covers (ADR-0013) (web.Caddyfile).
set -eu
# The value is split on blanks, never expanded as a pattern.
set -f

origins=''
for origin in ${TOHE_GAME_ORIGINS:-}; do
  if ! printf '%s\n' "$origin" |
    grep -Eqx -e 'https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+(:[0-9]{1,5})?' \
      -e 'http://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+localhost(:[0-9]{1,5})?'; then
    echo "web: TOHE_GAME_ORIGINS: \"$origin\" is not an https origin, such as https://game-hello.example.com" >&2
    exit 1
  fi
  origins="${origins:+$origins }$origin"
done
if [ -z "$origins" ]; then
  echo "web: TOHE_GAME_ORIGINS is required: the known games' origins, space-separated," \
    "such as https://game-hello.example.com" >&2
  exit 1
fi

# One space between origins, whatever blanks the value held.
TOHE_GAME_ORIGINS="$origins"
export TOHE_GAME_ORIGINS
exec caddy run --config /etc/caddy/Caddyfile --adapter caddyfile
