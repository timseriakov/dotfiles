#!/bin/bash
set -euo pipefail
repo=$(cd "$(dirname "$0")" && pwd -P)
config=$HOME/.config/frp
bin=$HOME/.local/bin
agents=$HOME/Library/LaunchAgents
skills=$HOME/.agents/skills
umask 077
mkdir -p "$config" "$bin" "$agents" "$skills"
if [[ ! -f $config/config.env ]]; then
  cp "$repo/config/config.example.env" "$config/config.env"
  echo 'Fill ~/.config/frp/config.env and restore token, then rerun.' >&2
  exit 1
fi
. "$config/config.env"
[[ -s $config/token && $FRP_DOMAIN != share.example.com && $FRP_LABEL =~ ^[a-zA-Z0-9.-]+$ ]] || { echo 'Check token and config.env' >&2; exit 1; }
work=$(mktemp -d)
trap 'rm -f "$work/archive" "$work/frpc" "$work/lego" "$work/agent.plist"; rmdir "$work"' EXIT
fetch() {
  [[ -x $1 ]] && return 0
  [[ $(uname -sm) == 'Darwin arm64' ]] || { echo 'Install binaries manually on this architecture' >&2; exit 1; }
  curl -fsSL "https://github.com/$2" -o "$work/archive"
  echo "$3  $work/archive" | shasum -a 256 -c -
  tar -xOzf "$work/archive" "$4" > "$work/${1##*/}"
  install -m 700 "$work/${1##*/}" "$1"
}
fetch "$bin/frpc" fatedier/frp/releases/download/v0.72.1/frp_0.72.1_darwin_arm64.tar.gz 05b04f1b23ada78c1bd683f510914e4631e8726a3c069a2ab0327600b0aea6cc frp_0.72.1_darwin_arm64/frpc
fetch "$config/lego" go-acme/lego/releases/download/v4.32.0/lego_v4.32.0_darwin_arm64.tar.gz 9f27d84c511b5d1d9b2e8fe11cca5e48afab86a0e6d1e1b7964bd8b2d1f88b5c lego
backup=$config/backup-$(date +%Y%m%d-%H%M%S)-$$
save() {
  if [[ -e $1 || -L $1 ]]; then
    mkdir -p "$backup"
    mv "$1" "$backup/"
    echo "Backup: $backup/${1##*/}"
  fi
}
link() {
  [[ -e $1 ]] || exit 1
  if [[ -L $2 && $(readlink "$2") == "$1" ]]; then return; fi
  save "$2"
  ln -s "$1" "$2"
}
link "$repo/bin/share" "$bin/share"
link "$repo/bin/share_url.py" "$bin/share_url.py"
link "$repo/config/client.toml" "$config/client.toml"
link "$repo/bin/renew" "$config/renew"
link "$(dirname "$repo")/omp/agent/skills/frp-share" "$skills/frp-share"
if [[ -f $config/acme/certificates/$FRP_DOMAIN.key ]]; then
  plist=$agents/$FRP_LABEL.plist
  sed -e "s|@HOME@|$HOME|g" -e "s|@LABEL@|$FRP_LABEL|g" "$repo/launchd/renew.plist.template" > "$work/agent.plist"
  plutil -lint "$work/agent.plist"
  if ! cmp -s "$work/agent.plist" "$plist"; then
    save "$plist"
    install -m 600 "$work/agent.plist" "$plist"
    launchctl bootout "gui/$UID/$FRP_LABEL" 2>/dev/null || true
  fi
  launchctl print "gui/$UID/$FRP_LABEL" >/dev/null 2>&1 || launchctl bootstrap "gui/$UID" "$plist"
fi
