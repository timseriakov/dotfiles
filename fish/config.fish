if test -f ~/dev/dotfiles/fish/secrets.fish
    source ~/dev/dotfiles/fish/secrets.fish
end


# Start the dedicated Alacritty tmux session even when Alacritty was opened from tmux.
if test "$TMUX_AUTO_SESSION" = alacritty
    set -l current_tmux_session (tmux display-message -p '#S' 2>/dev/null)
    if test "$current_tmux_session" != alacritty
        set -e TMUX TMUX_PANE TERM_PROGRAM
    end
end

# Start tmux automatically only when allowed
if status is-interactive
    if test -t 0; and not set -q TMUX; and test "$TMUX_AUTO" != 0; and not set -q NO_TMUX; and not set -q IN_NEOVIDE; and not set -q NVIM; and not set -q VSCODE_PID; and not set -q TERM_PROGRAM; and not set -q ANTIGRAVITY_AGENT; and not set -q CODEX_SHELL
        if test "$TMUX_AUTO_SESSION" = alacritty
            if not tmux has-session -t alacritty 2>/dev/null
                tmux new-session -d -s alacritty
            end

            tmux set-option -t alacritty status off
            exec tmux attach-session -t alacritty
        end

        if /bin/bash -c 'read -t 3 -n 1 -p "Starting tmux in 3 seconds... (n to skip) " key; echo; if [[ "$key" == "n" || "$key" == "N" ]]; then exit 1; fi'
            # Always land SSH/Moshi auto-attach in `up`, even when another client is there.
            if tmux has-session -t up 2>/dev/null
                exec tmux attach-session -t up
            else if tmux has-session 2>/dev/null
                exec tmux attach
            else
                exec tmux
            end
        else
            echo "Tmux launch aborted."
        end
    end
end

if set -q NVIM
    set -gx TMPDIR /tmp
end

# Prompt initialized from conf.d/40-plugins.fish (interactive only)

# Make API keys visible to GUI apps launched by macOS (SourceGit, etc.).
if status is-interactive
    if set -q OPENAI_API_KEY
        set -l launchd_openai_key (launchctl getenv OPENAI_API_KEY 2>/dev/null)
        if test "$launchd_openai_key" != "$OPENAI_API_KEY"
            launchctl setenv OPENAI_API_KEY "$OPENAI_API_KEY"
        end
    end
end

# Increase file descriptor limit for interactive shells (macOS)
if status --is-interactive
    set -l nofile_limit (ulimit -n)
    if string match -rq '^[0-9]+$' -- $nofile_limit
        test $nofile_limit -lt 65536; and ulimit -n 65536
    end
end

# Note: Antigravity PATH managed in conf.d/10-path.fish
# Note: Homebrew PATH managed in conf.d/10-path.fish


# Use Tailscale.app CLI (matches running daemon from the app)
alias tailscale "/Applications/Tailscale.app/Contents/MacOS/Tailscale"

# bun (PATH entry added in conf.d/10-path.fish)
set --export BUN_INSTALL "$HOME/.bun"

# OpenClaw Completion
set -l openclaw_completions "$HOME/.openclaw/completions/openclaw.fish"
if test -f "$openclaw_completions"
    source "$openclaw_completions"
end

# x-cmd
test ! -e "$HOME/.x-cmd.root/local/data/fish/rc.fish" || source "$HOME/.x-cmd.root/local/data/fish/rc.fish" # boot up x-cmd.

# Keep Starship on the repo-managed config even if x-cmd exports its own.
set -gx STARSHIP_CONFIG "$HOME/.config/starship.toml"

# pnpm managed via conf.d/10-path.fish
set -gx PNPM_HOME "/Users/tim/Library/pnpm"

# mimocode
fish_add_path /Users/tim/.mimocode/bin


# Added by jcode installer
if not contains "/Users/tim/.local/bin" $PATH
    set -gx PATH "/Users/tim/.local/bin" $PATH
end
