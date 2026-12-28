#!/usr/bin/env bash
set -euo pipefail

x=$1 y=$2 client=$3
state="${TMPDIR:-/tmp}/drag_status_cache-$(id -u)"
plugin="$HOME/.tmux/plugins/tmux-mouse-swipe/scripts/handle_mouse_swipe.sh"
[[ -f "$state" ]] || exit 0
IFS=- read -r start_x start_y < "$state"
dx=$((x - start_x)) dy=$((y - start_y))
abs_x=${dx#-} abs_y=${dy#-}

if (( abs_y <= abs_x )); then
    exec "$plugin" up "$x" "$y"
fi
rm -f "$state"

current=$(tmux display-message -p -c "$client" '#{session_name}')
sessions=()
while IFS= read -r name; do
    sessions+=("$name")
done < <(tmux list-sessions -F '#{session_name}')
count=${#sessions[@]}
for ((i = 0; i < count; i++)); do
    [[ ${sessions[i]} == "$current" ]] && break
done
(( i < count )) || exit 0
step=1
(( dy < 0 )) && step=-1
for ((n = 0; n < count; n++)); do
    i=$(( (i + step + count) % count ))
    case ${sessions[i]} in
        alacritty|mon) continue ;;
    esac
    tmux switch-client -c "$client" -t "=${sessions[i]}"
    break
done
