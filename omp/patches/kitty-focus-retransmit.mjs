/**
 * Resend kitty images when the terminal regains focus.
 *
 * tmux forwards DCS passthrough only to clients currently viewing the pane's
 * window (and skips panes marked for redraw). Images OMP uploaded while its
 * pane was hidden never reach Kitty, but pi-tui's image store still marks
 * them `held` per screen, so the placeholder cells stay blank forever after
 * switching back. Enable focus reporting for inline sessions too (tmux sends
 * `ESC [ I` on window/session switches once `focus-events on` is set), forget
 * the held images on focus-in, and repaint so the visible ones are uploaded
 * and placed again.
 */
export function createKittyFocusRetransmitPatches({ replaceAny }) {
  function patchTerminalImagesInvalidate(content) {
    const method = `\tinvalidate(screen?: Screen): void {
\t\tfor (const entry of this.#entries.values()) {
\t\t\tfor (const target of screen ? [screen] : (["main", "alternate"] as const)) {
\t\t\t\tentry.held.delete(target);
\t\t\t\tentry.virtual[target].clear();
\t\t\t}
\t\t}
\t}

`;

    const anchor = `\t/**
\t * The terminal display was reset (history and screen cleared): free every
\t * kitty image now; the next sequences transmit the drawn ones again.
\t */
\treset(): void {`;

    return replaceAny(
      content,
      [anchor],
      `\t/**
\t * A multiplexer only forwards graphics while a client shows this pane:
\t * forget what each screen holds so the next writes transmit and place the
\t * images their rows draw again.
\t */
${method}${anchor}`,
      "pi-tui image store invalidate",
    ).content;
  }

  function patchHostFocusRetransmit(content) {
    let out = replaceAny(
      content,
      [
        `\t\thaltRenderer = () => {
\t\t\tdebug?.stop();
\t\t\tbackend.stop();
\t\t};
\t\tbackend.start();`,
      ],
      `\t\tconst unwatchFocus = driver.onInput(event => {
\t\t\tif (event.type !== "focus" || !event.focused) return;
\t\t\tdriver.images.invalidate();
\t\t\tbackend.requestRender();
\t\t});
\t\thaltRenderer = () => {
\t\t\tunwatchFocus();
\t\t\tdebug?.stop();
\t\t\tbackend.stop();
\t\t};
\t\tbackend.start();`,
      "pi-tui host focus image retransmit",
    ).content;

    out = replaceAny(
      out,
      [
        `\t\t\tsetMouse(tracking) {
\t\t\t\tmouse = tracking;
\t\t\t\tdriver.setMouse(tracking, options.screen?.() === "fullscreen");
\t\t\t\tif (tracking === "off") backend.clearHover();
\t\t\t},`,
      ],
      `\t\t\tsetMouse(tracking) {
\t\t\t\tmouse = tracking;
\t\t\t\t// Inline panes in a multiplexer can miss uploads while hidden; focus tells them to resend.
\t\t\t\tdriver.setMouse(tracking, options.screen?.() === "fullscreen" || driver.identity.multiplexer !== null);
\t\t\t\tif (tracking === "off") backend.clearHover();
\t\t\t},`,
      "pi-tui host inline multiplexer focus reporting",
    ).content;

    out = replaceAny(
      out,
      [
        `\t\t\tstop() {
\t\t\t\t// Graceful shutdown: the whole transcript goes into terminal history before the terminal is handed back.
\t\t\t\ttry {
\t\t\t\t\tbackend.flush();
\t\t\t\t} finally {
\t\t\t\t\tbackend.stop();
\t\t\t\t}
\t\t\t},`,
      ],
      `\t\t\tstop() {
\t\t\t\tunwatchFocus();
\t\t\t\t// Graceful shutdown: the whole transcript goes into terminal history before the terminal is handed back.
\t\t\t\ttry {
\t\t\t\t\tbackend.flush();
\t\t\t\t} finally {
\t\t\t\t\tbackend.stop();
\t\t\t\t}
\t\t\t},`,
      "pi-tui host focus listener cleanup",
    ).content;

    return replaceAny(
      out,
      [
        `\t\t\t\t\tconst fullscreen = options.screen?.() === "fullscreen";
\t\t\t\t\tif (fullscreen) driver.setMouse(mouse, true);
\t\t\t\t\tif (!fullscreen || backend.wroteHistory) driver.resetDisplay();
\t\t\t\t\tbackend.start();`,
      ],
      `\t\t\t\t\tconst fullscreen = options.screen?.() === "fullscreen";
\t\t\t\t\tif (fullscreen || driver.identity.multiplexer !== null) driver.setMouse(mouse, true);
\t\t\t\t\tif (!fullscreen || backend.wroteHistory) driver.resetDisplay();
\t\t\t\t\tbackend.start();`,
      "pi-tui host suspend multiplexer focus reporting",
    ).content;
  }

  return { patchTerminalImagesInvalidate, patchHostFocusRetransmit };
}
