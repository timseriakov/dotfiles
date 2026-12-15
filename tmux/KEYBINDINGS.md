# Tmux Keybindings

Отдельная карта биндов для текущего tmux-setup.

## Basics

- `Ctrl-a` — leader
- `Ctrl-a Ctrl-a` — отправить literal `Ctrl-a` в приложение
- `Ctrl-a r` — reload config

## Windows and panes

| Key                | Action                                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------- |
| `Ctrl-a c`         | новое окно в текущей директории                                                                                 |
| `Ctrl-a Enter`     | split horizontal                                                                                                |
| `Ctrl-a =`         | split vertical                                                                                                  |
| `cmd+t` / `cmd+е`  | новое окно через kitty → `F1`                                                                                   |
| `cmd+a` / `cmd+ф`  | новое окно через kitty → `F1`                                                                                   |
| `cmd+q` / `cmd+й`  | убить pane через kitty → `F2`                                                                                   |
| `alacritty: cmd+a` | убить окно через alacritty → `F3`                                                                               |
| `cmd+enter`        | horizontal split через kitty → `F4`                                                                             |
| `cmd+z` / `cmd+я`  | zoom/unzoom pane через kitty → `F5`; zoomed pane получает фокус, при unzoom фокус возвращается на соседнюю pane |
| `cmd+r` / `cmd+к`  | rename window через kitty → `F6`                                                                                |
| `cmd+s` / `cmd+ы`  | session picker через kitty → `Ctrl-a s`                                                                         |
| `cmd+j` / `cmd+о`  | предыдущее окно через kitty → `F9`                                                                              |
| `cmd+k` / `cmd+л`  | следующее окно через kitty → `F10`                                                                              |
| `cmd+h` / `cmd+р`  | предыдущая session, кроме popup/alacritty/monitor/mon → `Ctrl-a (`                                              |
| `cmd+l` / `cmd+д`  | следующая session, кроме popup/alacritty/monitor/mon → `Ctrl-a )`                                               |

## Moshi volume buttons

В Moshi назначить Volume Up → Advanced binding `S-F11`, Volume Down → `S-F12`.
Оба сочетания работают без leader: `S-F11` — следующая session с пропуском
popup/alacritty/monitor/mon, `S-F12` — следующее окно. Обычные `F11`/`F12` остаются
за поиском.

## Layout and moving things

| Key                         | Action                                    |
| --------------------------- | ----------------------------------------- |
| `Ctrl-a i`                  | переместить окно перед указанным индексом |
| `Ctrl-a u`                  | swap окна с указанным индексом            |
| `Ctrl-a m`                  | перенести pane в выбранное окно           |
| `Ctrl-a M`                  | втянуть pane из другого окна в текущее    |
| `Ctrl-a E`                  | `select-layout -E`                        |
| click по status line        | перейти в окно                            |
| middle click по status line | закрыть окно                              |

## Popup and sessions

| Key                       | Action                                                                                            |
| ------------------------- | ------------------------------------------------------------------------------------------------- |
| `cmd+f` / `cmd+а`         | persistent popup shell через kitty → `F7` ; если открыт `workmux sidebar`, он сначала закрывается |
| `cmd+alt+f` / `cmd+alt+а` | ephemeral popup shell через kitty → `F8` ; если открыт `workmux sidebar`, он сначала закрывается  |
| `Ctrl-a f`                | promote popup в окно (только внутри popup)                                                        |
| `Ctrl-a g`                | promote popup в vertical split (только внутри popup)                                              |
| `Ctrl-a G`                | promote popup в horizontal split (только внутри popup)                                            |
| `Ctrl-a s`                | `sesh` session picker                                                                             |
| `cmd+s` / `cmd+ы`         | `sesh` session picker через kitty                                                                 |
| `cmd+h` / `cmd+р`         | previous session через kitty; пропускает popup/alacritty/monitor/mon                              |
| `cmd+l` / `cmd+д`         | next session через kitty; пропускает popup/alacritty/monitor/mon                                  |
| `Ctrl-a C`                | создать named session                                                                             |
| `Ctrl-a X`                | убить текущую session                                                                             |
| `Ctrl-a S`                | popup session picker                                                                              |
| `Ctrl-a @`                | вынести pane в отдельную session                                                                  |

## Workmux

| Key             | Action                                                                                                                   |
| --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `Ctrl-a e`      | `workmux sidebar`                                                                                                        |
| `Ctrl-a b`      | `choose-tree -Zw`                                                                                                        |
| `Ctrl-a w`      | popup `workmux dashboard -s`                                                                                             |
| `Ctrl-a W`      | full `workmux dashboard`                                                                                                 |
| `Alt+Tab`       | открыть sidebar и выбрать next agent (без tmux error)                                                                    |
| `Alt+Shift+Tab` | открыть sidebar и выбрать previous agent (без tmux error; дополнительно продублировано через `M-BTab` для совместимости) |
| `Tab`           | `workmux last-agent`                                                                                                     |
| `L`             | `workmux last-done`                                                                                                      |

## Copy mode

| Key        | Action                                                      |
| ---------- | ----------------------------------------------------------- |
| `Ctrl-a v` | войти в copy-mode                                           |
| `v` / `м`  | начать выделение                                            |
| `y` / `н`  | копировать selection                                        |
| `Enter`    | копировать selection                                        |
| `q` / `й`  | выйти; если есть selection — скопировать в `pbcopy` и выйти |
| `a` / `ф`  | выйти из copy-mode                                          |
| `i` / `ш`  | очистить selection                                          |
| `p` / `з`  | выйти и вставить buffer                                     |
| `Ctrl-v`   | выйти и вставить buffer                                     |
| `F1`       | выделить всё в copy-mode                                    |

## Search helpers

| Key                | Action                                                              |
| ------------------ | ------------------------------------------------------------------- |
| `alacritty: cmd+f` | copycat search через alacritty → `F11`                              |
| `cmd+u` / `cmd+г`  | copycat mode для URL/path/session-like шаблонов через kitty → `F12` |
| `Ctrl-a ?`         | copycat search                                                      |
| `Ctrl-a /`         | search по scrollback через fuzzback                                 |

## RU layout duplicates

Если раскладка осталась русской, часть биндов всё равно дублируется:

- `r` / `к`
- `v` / `м`
- `y` / `н`
- `q` / `й`
- `e` / `у`
- `w` / `ц`

## Notes

- `Ctrl-b` отключён.
- В tmux prompt'ах (`rename-window`, `command-prompt`, etc.) теперь включён `vi`-режим через `status-keys vi`.
- Шпаргалка по tmux prompt vi-mode:
  - insert mode: обычный ввод текста
  - `Esc`: перейти в normal mode
  - `i` / `a`: вернуться в insert mode
  - `Enter`: подтвердить prompt
  - `Ctrl-C`: отменить/закрыть prompt
  - `h` / `l`: движение по символам
  - `b` / `w` / `e`: движение по словам
  - `0` / `$`: начало / конец строки
  - `x`: удалить символ
  - `dw` / `db` / `D`: удалить слово / назад по слову / до конца строки
- `Alt+Backspace` в tmux prompt'ах удаляет слово влево; для надёжности это также принудительно мапится на `Ctrl-W` на уровне терминала (kitty/tmux/alacritty). Контракт: этот маппинг не трогать, а `Ctrl-W` нигде не занимать — на уровне байтов это та же клавиша, что `Alt+Backspace`. В OMP git TUI поэтому на `alt+g`.
- Часть сценариев copy-mode использует `pbcopy`.
- Popup shell бывает двух типов: persistent и ephemeral.
- Setup глубоко интегрирован с `workmux`.

## Kitty passthrough notes

Если смотришь на tmux-конфиг напрямую, часть действий живёт на внутренних `F*`, но в реальном использовании ты жмёшь kitty-бинды:

- `cmd+t` / `cmd+е` и `cmd+a` / `cmd+ф` → `F1`
- `cmd+q` / `cmd+й` → `F2`
- `cmd+enter` → `F4`
- `cmd+z` / `cmd+я` → `F5`
- `cmd+r` / `cmd+к` → `F6`
- `cmd+f` / `cmd+а` → `F7`
- `cmd+alt+f` / `cmd+alt+а` → `F8`
- `cmd+s` / `cmd+ы` → literal `Ctrl-a s`
- `cmd+h` / `cmd+р` → literal `Ctrl-a (`
- `cmd+l` / `cmd+д` → literal `Ctrl-a )`
- `cmd+j` / `cmd+о` → `F9`
- `cmd+k` / `cmd+л` → `F10`
- `cmd+u` / `cmd+г` → `F12`

Не подтверждено через kitty-layer: `F3`, `F11`. Но они подтверждены через `alacritty/alacritty.toml`: `cmd+a → F3`, `cmd+f → F11`.
