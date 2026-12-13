function tuigram
    if set -q TMUX_PANE; and test (count $argv) -eq 0; and test -t 1
        switch (tmux display-message -t "$TMUX_PANE" -p '#{client_termname}:#{allow-passthrough}' 2>/dev/null)
            case xterm-kitty:on xterm-kitty:all
                set -fx NODE_OPTIONS "$NODE_OPTIONS --import=$HOME/dev/dotfiles/tuigram/kitty-tmux.mjs"
        end
    end
    command tuigram $argv
end
