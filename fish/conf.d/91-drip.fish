# Fish supplies the previous command's status and duration to fish_postexec.
status is-interactive; or return
command -q drip; or return

function __drip_postexec --on-event fish_postexec
    set -l code $status
    test "$CMD_DURATION" -ge 30000; or return
    test "$DRIP_HOOK" != off; or return
    contains -- $code 130 143; and return

    # Keep arguments, assignments and pipelines out of Drip's persistent history.
    set -l program (string match -rg -- '^\s*(?:(?:command|time|env|sudo)\s+|\w+=\S+\s+)*(?:[^\s]*/)?([a-zA-Z0-9_][a-zA-Z0-9_.+-]*)(?:\s|$)' "$argv[1]")
    test (count $program) -eq 1; or return
    contains -- $program drip omp claude codex gemini plannotator tmux workmux fish bash zsh ssh mosh vim nvim vi less man yazi htop btop; and return

    set -l seconds (math --scale=0 "$CMD_DURATION / 1000")
    set -l hours (math --scale=0 "$seconds / 3600")
    set -l minutes (math --scale=0 "$seconds % 3600 / 60")
    set seconds (math "$seconds % 60")
    set -l duration
    test $hours -gt 0; and set -a duration "$hours ч"
    test $minutes -gt 0; and set -a duration "$minutes мин"
    test $seconds -gt 0; and set -a duration "$seconds с"
    set -l card ok "$program · $duration" --sound none --seconds 5
    if test $code -ne 0
        set card fail "$program · $duration" -d "Код выхода: $code" --sound Sosumi --seconds 8
    end

    # watching uses the inherited TMUX_PANE and the terminal app; never hold up the prompt.
    command sh -c 'drip watching; [ "$?" = 1 ] && drip "$@"' drip $card --id "fish:$fish_pid" </dev/null >/dev/null 2>&1 &
    disown $last_pid 2>/dev/null
end
