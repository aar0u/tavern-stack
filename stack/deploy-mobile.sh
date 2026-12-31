#!/usr/bin/env bash
# deploy-mobile.sh [adb-device]   install or update SillyTavern in Termux on the phone and (re)start it (default: diting)
#
# Chat goes straight to the magpie on the phone (127.0.0.1:3425, which asks for no key from the phone itself), model $MODEL.
# Needs adb with root, and the tmux session `svc` (the phone's own `svc` script) running: SillyTavern becomes its window `tavern`.
# Everything is in ~/tavern-stack there; chats and other data in ~/tavern-stack/SillyTavern/data survive a deployment.
# PC_HOST: the IP address of the machine that runs the image backends; pictures work only while it is on.
set -euo pipefail

DEVICE="${1:-192.168.31.217:5555}"
MODEL="${MODEL:-workbuddy-ai/deepseek-v4.1-flash}"
PC_HOST="${PC_HOST:-192.168.31.171}"
DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
REMOTE_TAR=/data/local/tmp/tavern-stack.tar.gz

stage="$(mktemp -d)"
trap 'rm -rf "$stage"' EXIT
pkg="$stage/pkg"
mkdir -p "$pkg/seed"

cp "$DIR/init.sh" "$DIR/merge-settings.mjs" "$pkg/"
cp -r "$DIR/seed/scripts" "$DIR/seed/avatars" "$pkg/seed/"
python3 -I - "$DIR/seed/settings.json" "$pkg/seed/settings.json" "$MODEL" "$PC_HOST" <<'EOF'
import json, sys
source, target, model, pc_host = sys.argv[1:]
settings = json.load(open(source, encoding="utf8"))
magpie = "http://127.0.0.1:3425/v1"
settings["oai_settings"].update(custom_url=magpie, custom_model=model)
settings["extension_settings"]["storyOracle"].update(endpoint=magpie, model=model)
sd = settings["extension_settings"]["sd"]
for key, value in sd.items():
    if isinstance(value, str):
        sd[key] = value.replace("host.docker.internal", pc_host)
json.dump(settings, open(target, "w", encoding="utf8"), ensure_ascii=False, indent=4)
EOF

# SillyTavern refuses requests to private addresses that are not listed; the variable replaces its default list, so loopback is repeated.
printf "export SILLYTAVERN_PRIVATEADDRESSWHITELIST_ALLOWEDRANGES='%s'\n" "[\"127.0.0.0/8\",\"::1/128\",\"$PC_HOST\"]" > "$pkg/env.sh"

cat > "$pkg/start.sh" <<'EOF'
#!/usr/bin/env bash
# Runs in Termux: installs SillyTavern if it is missing, applies the seed, starts the server in the foreground.
set -euo pipefail
cd "$(dirname -- "${BASH_SOURCE[0]}")"
base="$PWD"
app="$base/SillyTavern"

if [ ! -d "$app" ]; then
  # Moved into place only when complete, so an interrupted install is done again.
  rm -rf "$app.tmp"
  git clone --depth 1 -b release https://github.com/SillyTavern/SillyTavern.git "$app.tmp"
  (cd "$app.tmp" && npm install --no-audit --no-fund --omit=dev)
  mv "$app.tmp" "$app"
fi

ST_APP_DIR="$app" ST_EXT_DIR="$app/public/scripts/extensions/third-party" ST_PLUGIN_DIR="$app/plugins" \
  ST_SEED_DIR="$base/seed" ST_MERGE_SETTINGS="$base/merge-settings.mjs" sh "$base/init.sh"

# No login, and every IPv4 address is admitted: whoever is on the same network as the phone can use it.
export SILLYTAVERN_LISTEN=true
export SILLYTAVERN_WHITELIST='["127.0.0.1","::1","0.0.0.0/0"]'
export SILLYTAVERN_ENABLESERVERPLUGINS=true
export SILLYTAVERN_BROWSERLAUNCH_ENABLED=false
. "$base/env.sh"
cd "$app"
exec node server.js
EOF

tar -C "$pkg" -czf "$stage/pkg.tar.gz" .

case "$DEVICE" in *:*) adb connect "$DEVICE" ;; esac
uid="$(adb -s "$DEVICE" shell pm list packages -U com.termux | tr -d '\r' | sed -n 's/^package:com\.termux uid:\([0-9]*\)$/\1/p')"
: "${uid:?Termux not found on $DEVICE}"

# Runs the script on stdin as the Termux user (group 3003 is network access).
termux() {
  { printf 'export PREFIX=/data/data/com.termux/files/usr HOME=/data/data/com.termux/files/home\nexport PATH=$PREFIX/bin:$PATH\ncd ~\n'; cat; } |
    adb -s "$DEVICE" shell "su -g $uid -G 3003 $uid -c '/data/data/com.termux/files/usr/bin/bash -s'"
}

termux <<'EOF'
set -eu
tmux has-session -t =svc || { echo "[ERROR] start \`svc\` in Termux first" >&2; exit 1; }
curl -sf -m 15 -o /dev/null http://127.0.0.1:3425/v1/models || { echo "[ERROR] magpie does not answer on port 3425" >&2; exit 1; }
EOF

adb -s "$DEVICE" push "$stage/pkg.tar.gz" "$REMOTE_TAR"

# Files are unpacked inside the tmux window, not here: what this root shell creates gets an SELinux label that Termux cannot write to.
termux <<EOF
set -eu
if tmux list-windows -t =svc -F '#W' | grep -qx tavern; then tmux kill-window -t =svc:=tavern; fi
for _ in \$(seq 20); do curl -s -m 2 -o /dev/null http://127.0.0.1:8000/ || break; sleep 1; done
if curl -s -m 2 -o /dev/null http://127.0.0.1:8000/; then echo "[ERROR] port 8000 is still in use" >&2; exit 1; fi
tmux new-window -d -t =svc: -n tavern -c ~ "mkdir -p tavern-stack && cd tavern-stack && rm -rf seed && tar -xzf $REMOTE_TAR && bash start.sh; echo '[tavern exited]'; exec bash"
EOF

echo "Waiting for SillyTavern (the first time it is downloaded and installed)..."
termux <<'EOF'
for _ in $(seq 300); do
  if curl -sf -m 5 -o /dev/null http://127.0.0.1:8000/; then echo "SillyTavern is up"; exit 0; fi
  if tmux capture-pane -p -t =svc:=tavern | grep -qxF '[tavern exited]'; then break; fi
  sleep 2
done
echo "[ERROR] SillyTavern did not start; last output:" >&2
tmux capture-pane -p -S -40 -t =svc:=tavern >&2
exit 1
EOF
adb -s "$DEVICE" shell rm -f "$REMOTE_TAR"
case "$DEVICE" in *:*) echo "http://${DEVICE%:*}:8000" ;; esac
