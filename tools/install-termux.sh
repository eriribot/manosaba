#!/data/data/com.termux/files/usr/bin/bash
# Bootstrap an Android install from the downloaded release, including a new tavern if needed.
set -eu
if [[ $# -lt 1 || ! -r "$1" ]]; then
  echo '用法：bash install-termux.sh 下载的资源包.zip [--root 安装目录]' >&2
  exit 1
fi
archive=$(realpath -- "$1")
shift
host=${SILLYTAVERN_HOME:-"$HOME/SillyTavern"}
packages=()
command -v git >/dev/null || packages+=(git)
command -v flock >/dev/null || packages+=(util-linux)
if ! node -e "require('node:sqlite').DatabaseSync" >/dev/null 2>&1; then
  if command -v node >/dev/null && dpkg-query -s nodejs 2>/dev/null | grep -q '^Status: install ok installed$'; then
    packages+=(nodejs)
  else
    packages+=(nodejs-lts)
  fi
fi
command -v npm >/dev/null || packages+=(npm)
if (( ${#packages[@]} )); then pkg install -y "${packages[@]}"; fi
node -e "require('node:sqlite').DatabaseSync" >/dev/null
(
  flock -x 9
  if [[ ! -e "$host" ]]; then
    mkdir -p -- "$(dirname -- "$host")"
    git clone --depth 1 --branch release https://github.com/SillyTavern/SillyTavern.git "$host"
  fi
  if [[ ! -f "$host/src/plugin-loader.js" || ! -f "$host/package.json" ]]; then
    echo "找不到酒馆安装：$host 。已有酒馆请设置 SILLYTAVERN_HOME 指向它的目录。" >&2
    exit 1
  fi
  cd -- "$host"
  if ! node -e "for (const m of ['express','yaml','yauzl']) require.resolve(m)" >/dev/null 2>&1; then
    npm install --omit=dev --no-audit --no-fund
  fi
) 9>"$HOME/.manosaba-bootstrap.lock"
export SILLYTAVERN_HOME="$host"
manager=$(mktemp --suffix=.mjs "${TMPDIR:-$HOME}/manosaba-assets.XXXXXXXX")
trap 'rm -f -- "$manager"' EXIT
unzip -p "$archive" tools/mobile-assets.mjs > "$manager"
node "$manager" install "$archive" "$@"
