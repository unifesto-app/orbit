#!/usr/bin/env bash
set -euo pipefail

# Copies this repo to orbit-server and builds + starts Orbit's containers (and its Caddy) there.
# Nothing goes through a registry.
#   ./deploy/deploy.sh
#
# Needs on the server, in ~/orbit: the env files (api.env, web.env, galaxy.env; console.env is made empty if missing) and certs/ (origin.pem,
# origin.key: the Cloudflare origin cert for heyorbit.in). Port 22 is closed: SSH goes through AWS Session
# Manager with the `orbit` profile (`aws login --profile orbit`) and the key ~/.ssh/orbit-key. Docker there needs the buildx
# plugin (Ubuntu's docker-buildx): Compose builds through it, and drops its own builder in its next release.

SERVER="${SERVER:-ubuntu@i-0ed25dbc7842ed78e}"
KEY="${KEY:-$HOME/.ssh/orbit-key}"
REMOTE_DIR="${REMOTE_DIR:-/home/ubuntu/orbit}"
# Keepalives so a deploy waiting for another one's lock (silent for up to 15 minutes) keeps its session.
SSH_OPTS=(-i "$KEY" -o IdentitiesOnly=yes -o BatchMode=yes -o ConnectTimeout=30 -o ServerAliveInterval=30
  -o "ProxyCommand=aws ssm start-session --profile ${AWS_PROFILE:-orbit} --region ap-south-1 --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p")

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# The tar flags below are macOS (bsdtar) ones; stop here rather than after wiping the box's copy.
[[ "$(uname)" == Darwin ]] || { echo "deploy.sh runs from macOS (it uses bsdtar flags)" >&2; exit 1; }

# Everything on the box runs in one SSH session that holds a lock (flock on ~/orbit/.deploy.lock), so two
# deploys at once can't wipe each other's source mid-build or swap the other's Caddyfile. A second deploy waits
# for the first, up to 15 minutes, then runs with its own copy. The lock is held by the deploy's process on the
# box, so it ends when that does; the .deploy.lock file stays but holds nothing. The compose file and Caddyfile
# come from the source's deploy/ folder.
# Caddy mounts the Caddyfile as one file, which keeps the old copy after a replace, so a changed Caddyfile is
# validated first and then picked up by restarting Caddy (a second's blip). Unchanged: no restart. The swap
# happens only after the build, so a failed build leaves the running Caddy as it was.
# Read with `read`, not $(cat <<…): macOS's bash 3.2 mangles heredocs inside $( ).
IFS= read -r -d '' REMOTE <<'REMOTE' || true
set -euo pipefail
cd "$1"
exec 9>.deploy.lock
if ! flock -n 9; then
  echo "==> another deploy is running on the box; waiting for it to finish (up to 15 minutes)"
  flock -w 900 9 || { echo "the other deploy is still running after 15 minutes; try again later" >&2; exit 1; }
fi
echo "==> syncing source"
rm -rf src && mkdir -p src && tar -C src -xzf -
cp src/deploy/docker-compose.yml docker-compose.yml
# The Console's env file (TURNSTILE_SITE_KEY) came after the first deploys: an empty one keeps compose from refusing the
# whole stack before the owner fills it in.
touch console.env
cp src/deploy/Caddyfile Caddyfile.new
echo "==> building and starting"
changed=0
if ! cmp -s Caddyfile.new Caddyfile 2>/dev/null; then
  [ -f certs/origin.pem ] && [ -f certs/origin.key ] || { echo "certs/origin.pem and origin.key are missing" >&2; exit 1; }
  docker run --rm -v "$PWD/Caddyfile.new:/etc/caddy/Caddyfile:ro" -v "$PWD/certs:/etc/caddy/certs:ro" \
    caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
  [ -f Caddyfile ] || cp Caddyfile.new Caddyfile   # first deploy: a real file, not a directory, at the mount path
  changed=1
fi
# No provenance attestation: the images never leave the box, and its per-build ID gave every build a new image ID, so
# Compose restarted all four containers on every deploy, unchanged ones too.
BUILDX_NO_DEFAULT_ATTESTATIONS=1 docker compose up -d --build
if [ "$changed" = 1 ]; then mv Caddyfile.new Caddyfile; docker compose restart caddy; else rm Caddyfile.new; fi
docker compose ps
REMOTE

echo "==> packing the source"
# macOS tar packs Finder xattrs and file flags the box's GNU tar can't read; leave them out.
# The box builds api, web, galaxy and console only, so the apps' generated native projects (hundreds of MB
# with Pods) and local tooling stay behind too. `^` anchors a pattern at the root; without it bsdtar
# would also drop, say, a web/src/app/docs route.
# Packed to a file first: a tar that fails stops here (the box can't see its exit code through a pipe, and would
# build what arrived), and a deploy that waits for the lock sends the source as it was when it started.
PACK="$(mktemp -t orbit-deploy)"
trap 'rm -f "$PACK"' EXIT
COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata --no-fflags -C "$ROOT" \
  --exclude=node_modules --exclude=.git --exclude='^./docs' --exclude='*.log' --exclude='.env*' \
  --exclude=.next --exclude=.expo --exclude=dist \
  --exclude='^./app/ios' --exclude='^./app/android' --exclude='^./host/ios' --exclude='^./host/android' --exclude='^./hq/ios' --exclude='^./hq/android' --exclude='^./.claude' --exclude=.DS_Store \
  -czf "$PACK" .

echo "==> deploying to $SERVER:$REMOTE_DIR"
# The source is the session's input; the script goes base64 in the command, so the two don't mix and whatever
# login shell the box has passes it on untouched.
SCRIPT="$(printf '%s' "$REMOTE" | base64 | tr -d '\n')"
ssh "${SSH_OPTS[@]}" "$SERVER" "bash -c \"\$(echo $SCRIPT | base64 -d)\" deploy '$REMOTE_DIR'" < "$PACK"
