## Сообщения от имени пользователя

Даже в черновиках начинай сразу с сути, без приветствий и обращений по имени («Юр», «Юра»). Пиши от первого лица единственного числа: «я проверил», «сделаю», а не «мы проверили», «сделаем». Перед показом черновика и перед отправкой проверь начало сообщения и лицо глаголов.

## Telegram — точный чат перед отправкой

Перед отправкой сообщения проверяй, в какой именно чат оно нужно: у человека могут быть разные аккаунты и чаты, а обсуждение конкретной задачи идёт в одном из них. Не выбирай чат по умолчанию из address book; сверь контекст переписки или уточни чат, если из контекста это не следует однозначно.

## Web search providers

Choose `web_search` provider by task, not a fixed sequence. `exa` is the default for code and API questions; `parallel` for broader research; `serper` for Belarus/Minsk local services and exact local lookups; `keenable` for programming docs and releases (use English technical terms); `searxng` over Tailscale for bulk searches and as a local reserve; `tavily` last of the six, for general summaries. Switch provider when results are missing, stale or irrelevant, not by fanning the same query out to every provider. Never send secrets or private context to search engines.

For a known official URL, read it directly. Otherwise check the actual page, date and relevance, not just its domain. Stop after one authoritative answer for a simple question. For high-stakes or disputed facts cross-check independent sources. Never pass `auto`, status labels or providers absent from the tool schema.

If the tool lacks provider selection, use Fish: `omp search --model web/exa --compact -l 5 "query"` or `omp search --model web/serper --compact -l 5 "query"` (also `web/parallel`, `web/keenable`, `web/searxng`, `web/tavily`). Use a fresh `fish -lc` if the current shell predates credential changes. Skip unavailable providers; do not substitute a public SearXNG instance.

## Desktop and browser routing

Native macOS desktop accessibility and UI actions default to Agent Desktop. Read its OMP skills `~/.omp/agent/skills/agent-desktop/SKILL.md` and `~/.omp/agent/skills/agent-desktop-macos/SKILL.md` (or their project-owned source paths). If the active session says `Unknown skill`, read these files directly; OMP holds a per-session skill snapshot, and CLI `agent-desktop skills get ...` prints bundled guides but does not load a missing OMP skill. For exact CLI command syntax, consult the loaded skill, bundled guide, or `<command> --help`. Never silently restart the user's session.

- Web pages and browser automation: default to `ego-browser` (`ego-browser skill` for its current guide). Agent Desktop is not a webpage tool. Use Helium through OMP Browser Relay only when the task needs an existing Helium tab or ego-browser is unsuitable, and only with per-call `app.relay=true` plus an explicit intended `app.target`; never target a random/foreground tab or enable Relay globally.
- OMP's built-in WebKit engine (ABKit) is allowed only via an explicit `app: "webkit"` call. Use it for quick anonymous local checks, simple scraping, disposable isolated sessions, or WebKit-specific rendering; do not use OMP browser auto/own/Tern/Chromium modes. Switch to `ego-browser` for logins/sessions, complex web apps, Chromium-only APIs, or when WebKit lacks an API or misrenders.
- Check permissions read-only when unknown. Do not request/grant permissions or open System Settings unless the user explicitly asks.

## Hunk — live diff review (используй автоматически)

У пользователя установлен hunk — терминальный просмотрщик diff'ов с поддержкой живых сессий.

### Когда использовать

- **Пользователь просит посмотреть изменения, сделать code review** → проверь, запущен ли hunk.
- **Ты видишь `hunk diff` в списке процессов или активных сессий** → используй `hunk session *`.
- **Подходит для любого обсуждения diff'а** — открой сам или предложи пользователю открыть.

### Как работать

Сначала проверь, есть ли живая сессия:

```bash
hunk session list
```

Если есть — используй её. Если нет — предложи пользователю открыть `hunk diff` через palette (`cmd+p` → Review Changes).

Дальше стандартный flow:

```bash
hunk session review --repo . --json            # посмотреть структуру
hunk session navigate --file F --hunk N        # листать файлы и хунки
hunk session comment add --file F --new-line N --summary "..."  # заметки
```

### Skill

Полный скилл со всеми командами:

```
skill://hunk-review
```

Загружай если нужно больше деталей по конкретной команде.

## Plannotator links — Tailscale first

The user often opens links from a phone over Tailscale. Every user-facing Plannotator link, including Inbox thread links, MUST use the available tailnet HTTPS URL, never localhost/127.0.0.1. For Inbox, obtain `tailnet_url` from `plannotator inbox status --json` and preserve the original path, query, and `#thread=...` fragment. Tool responses may expose localhost as `url` even when `tailnet_url` is available: do not copy that local URL. Never guess a hostname or port. If no tailnet URL is available, report that blocker explicitly rather than presenting localhost as a remotely usable link. Keep loopback addresses for internal API calls and health checks.

Always include the actual clickable Tailscale HTTPS link in the chat when handing over a Plannotator plan, review, annotation, or Inbox message/thread; do not merely say it was opened, sent, or attached. This applies equally when the user is at the local computer and when connecting remotely. Use a Markdown link, not a URL inside inline code or a code block. Opening a browser or posting to Inbox does not replace providing the link in chat. Never claim that a link is available when tailnet publishing failed: report the failure explicitly.

## Browser-based human-in-the-loop — all tools

The same clickable Tailscale HTTPS handoff rule applies to EVERY locally hosted browser-based request for human input, approval, review, forms, decisions, or interaction, regardless of tool or framework, not only Plannotator. Before asking the user to open a local browser surface, obtain and verify its actual published tailnet URL, preserve its path/query/fragment, and include it as a clickable Markdown link in chat. Never hand over localhost, 127.0.0.1, 0.0.0.0, a LAN IP, or an unpublished local port as the user-facing URL. If no working tailnet route exists, report the blocker instead of claiming the handoff is ready; do not invent a route or weaken authentication/access controls to make it reachable. Public external services retain their real HTTPS URL; internal API calls and health checks may still use loopback. This policy applies equally to local and remote use.

## Публичные ссылки для внешних получателей

- Для самого пользователя сохраняй HTTPS через Tailscale по правилам выше. Только по явной просьбе открыть конкретный материал или сервис в интернет для внешних получателей используй `skill://frp-share` (если навык ещё не виден в сессии, читай `~/.agents/skills/frp-share/SKILL.md`). По умолчанию — `share PORT NAME` без пароля с осмысленным поддоменом по содержанию. По просьбе о пароле добавляй `-p`. Не отключай авторизацию приложения. Недоступность Tailscale не разрешает публичный туннель.
- Туннель открывает весь сервис любому обладателю ссылки. Для одного отчёта или демо публикуй только отдельную копию разрешённых файлов через изолированный локальный сервер, не рабочую папку, Inbox или интерфейс агента. Для CRM с реальными данными, админок, агентских панелей, конфиденциальных данных или действий записи требуется отдельное явное согласование рисков и объёма доступа.
- До передачи проверь локальный адрес и публичный HTTPS-адрес, включая нужный путь и ожидаемое содержимое. Верни кликабельную ссылку, укажи режим доступа, временность и как её закрыть. Сохрани PID конкретного процесса `share`. При неудаче закрой созданный туннель; не останавливай чужие процессы. Не отправляй ссылку третьим лицам без отдельного поручения.

## Terminal commands

- Never use `pty: true` or open an interactive Console for ordinary commands, checks, or long QA runs without an explicit user request. Run commands non-interactively; run long commands as ordinary background jobs. Do not use PTY merely to keep a command in the foreground or wait for completion.

## Cleanup

Delete what you no longer need once it is verified: `/tmp` build copies and extraction trees, downloaded tarballs, superseded binaries, and one-off verification directories. Caches are disposable — `bun pm cache rm` re-downloads on the next install. Never delete user data, session history, or the rollback artifacts a documented contract keeps.
