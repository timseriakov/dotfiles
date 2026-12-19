# qutebrowser loads config.py before its browser modules, then removes modules
# imported by config.py. Patch the preloaded JavaScript resource instead.
from qutebrowser.utils import resources

_webelem_js = resources._cache["javascript/webelem.js"]
_unsafe = """        elem.selectionStart = elem.value.length;
        elem.selectionEnd = elem.value.length;"""
_safe = """        if (elem.selectionStart !== null) {
            elem.selectionStart = elem.value.length;
            elem.selectionEnd = elem.value.length;
        }"""
assert _unsafe in _webelem_js or _safe in _webelem_js
resources._cache["javascript/webelem.js"] = _webelem_js.replace(_unsafe, _safe)

# The upstream caret color parser cannot read modern CSS colors (e.g. oklch).
_caret_js = resources._cache["javascript/caret.js"]
_caret_colors = """            const bg = axs.utils.getBgColor(style, elem);
            const fg = axs.utils.getFgColor(style, elem, bg);"""
_safe_caret_colors = """            const bg = axs.utils.getBgColor(style, elem) ||
                new axs.color.Color(255, 255, 255, 1);
            const fg = axs.utils.getFgColor(style, elem, bg) ||
                new axs.color.Color(0, 0, 0, 1);"""
assert _caret_colors in _caret_js or _safe_caret_colors in _caret_js
resources._cache["javascript/caret.js"] = _caret_js.replace(
    _caret_colors, _safe_caret_colors)


# qutebrowser's default completion columns are 30/70/0; session names are the
# only useful column, so give it the whole popup width.
from qutebrowser.completion.models import completionmodel, listcategory, miscmodels
from qutebrowser.utils import log, utils


def _wide_session_completion(*, info=None):
    from qutebrowser.misc import sessions
    utils.unused(info)
    model = completionmodel.CompletionModel(column_widths=(100, 0, 0))
    try:
        sess = (
            (name,)
            for name in sessions.session_manager.list_sessions()
            if not name.startswith("_")
        )
        model.add_category(listcategory.ListCategory("Sessions", sess))
    except OSError:
        log.completion.exception("Failed to list sessions!")
    return model


miscmodels.session = _wide_session_completion


# Clicking the statusbar URL edits the current URL, like focusing the address bar
# in a conventional browser. Use an event filter because PyQt/SIP does not
# reliably redispatch C++ virtual mouse events after monkey-patching a method.
from qutebrowser.commands import runners
from qutebrowser.config import config
from qutebrowser.mainwindow import mainwindow, tabwidget
from qutebrowser.mainwindow.statusbar import bar, keystring, searchmatch, url
from qutebrowser.qt.core import QEvent, QObject, QPoint, QRect, QUrl, Qt, QTimer
from qutebrowser.qt.widgets import QApplication, QLabel, QSizePolicy, QStyle, QTabWidget
from qutebrowser.browser.webengine import webview
from qutebrowser.utils import objreg, qtutils, usertypes
from qutebrowser.keyinput import modeman
from qutebrowser.api import cmdutils
from qutebrowser.misc import objects

def _should_close_temp_window(tabbed_browser, *, transfer=False):
    return (
        getattr(tabbed_browser, "_dotfiles_close_on_last_tab", False)
        and not transfer
        and tabbed_browser.widget.count() == 1
    )


def _install_temp_window_close_patch():
    """Close marked windows when their last tab closes, despite global blank."""
    from qutebrowser.mainwindow import tabbedbrowser as runtime_tabbedbrowser

    base = runtime_tabbedbrowser.TabbedBrowser
    if getattr(base, "_dotfiles_temp_window_close", False):
        return

    original = base.close_tab

    def close_tab(self, tab, *, add_undo=True, new_undo=True, transfer=False):
        if _should_close_temp_window(self, transfer=transfer):
            self._remove_tab(tab, add_undo=add_undo, new_undo=new_undo)
            self.close_window.emit()
            return
        original(self, tab, add_undo=add_undo, new_undo=new_undo, transfer=transfer)

    base.close_tab = close_tab
    base._dotfiles_orig_close_tab = original
    base._dotfiles_temp_window_close = True


objects.commands.pop("open-temp-window", None)


@cmdutils.register()
@cmdutils.argument("win_id", value=cmdutils.Value.win_id)
def open_temp_window(win_id: int) -> None:
    """Open a new window which closes after its last tab."""
    from qutebrowser.mainwindow import mainwindow as runtime_mainwindow

    source = objreg.get("tabbed-browser", scope="window", window=win_id)
    window = runtime_mainwindow.MainWindow(private=source.is_private)
    tabbed_browser = window.tabbed_browser
    tabbed_browser._dotfiles_close_on_last_tab = True
    tabbed_browser.tabopen(QUrl(config.val.url.default_page))
    window.show()


objects.commands.pop("completion-half-page", None)


@cmdutils.register(modes=[usertypes.KeyMode.command])
@cmdutils.argument("win_id", value=cmdutils.Value.win_id)
def completion_half_page(win_id: int, upwards: bool = False):
    """Move the selected completion half a viewport, stopping at the ends."""
    view = objreg.get("completion", scope="window", window=win_id, from_command=True)
    if not view.isVisible() or view.model() is None:
        return
    index = view.currentIndex()
    if not index.isValid():
        view.completion_item_focus("prev" if upwards else "next")
        index = view.currentIndex()
    if not index.isValid():
        return
    row_height = max(1, view.visualRect(index).height())
    steps = max(1, view.viewport().height() // row_height // 2)
    for _ in range(steps):
        candidate = view.indexAbove(index) if upwards else view.indexBelow(index)
        if not candidate.isValid():
            break
        index = candidate
    if index.parent().isValid():
        view.setCurrentIndex(index)
        view.scrollTo(index)



_orig_mainwindow_init = getattr(
    mainwindow.MainWindow,
    "_dotfiles_orig_init",
    mainwindow.MainWindow.__init__,
)
mainwindow.MainWindow._dotfiles_orig_init = _orig_mainwindow_init


class _StatusUrlClickFilter(QObject):
    def __init__(self, win_id, url_widget, parent=None):
        super().__init__(parent)
        self._win_id = win_id
        self._url_widget = url_widget

    def eventFilter(self, watched, event):
        if not (
            event.type() == QEvent.Type.MouseButtonPress
            and event.button() == Qt.MouseButton.LeftButton
        ):
            return False

        url_widget = self._url_widget
        if not url_widget.isVisible():
            return False

        pos = event.globalPosition().toPoint()
        if not url_widget.rect().contains(url_widget.mapFromGlobal(pos)):
            return False

        runners.CommandRunner(self._win_id).run_safely("cmd-set-text -s :open {url}")
        event.accept()
        return True

_orig_set_hover_url = getattr(
    url.UrlText,
    "_dotfiles_orig_set_hover_url",
    url.UrlText.set_hover_url,
)
url.UrlText._dotfiles_orig_set_hover_url = _orig_set_hover_url


def _ignore_hover_url(self, link):
    self._hover_url = None
    self._update_url()


url.UrlText.set_hover_url = _ignore_hover_url


def _disable_hover_url_status(window):
    try:
        window.tabbed_browser.cur_link_hovered.disconnect()
    except TypeError:
        pass
    window.status.url._hover_url = None
    window.status.url._update_url()


_bottom_mode_by_status = {}


def _bottom_mode_text(mode):
    if mode == usertypes.KeyMode.insert:
        return "-- INSERT MODE --"
    if mode == usertypes.KeyMode.passthrough:
        return "-- PASSTHROUGH MODE --"
    if mode == usertypes.KeyMode.caret:
        return "-- CARET MODE --"
    return ""


def _bottom_mode_style(mode):
    if mode == usertypes.KeyMode.insert:
        bg = config.val.colors.statusbar.insert.bg
        fg = config.val.colors.statusbar.insert.fg
    elif mode == usertypes.KeyMode.passthrough:
        bg = config.val.colors.statusbar.passthrough.bg
        fg = config.val.colors.statusbar.passthrough.fg
    elif mode == usertypes.KeyMode.caret:
        bg = config.val.colors.statusbar.caret.bg
        fg = config.val.colors.statusbar.caret.fg
    else:
        bg = config.val.colors.statusbar.normal.bg
        fg = config.val.colors.statusbar.normal.fg
    return f"font: {config.val.fonts.statusbar}; background-color: {bg}; color: {fg}; padding: 0 6px;"


def _ensure_bottom_mode_line(window):
    label = getattr(window, "_dotfiles_bottom_mode_line", None)
    if label is None:
        label = QLabel(window)
        label.setObjectName("DotfilesBottomModeLine")
        label.setSizePolicy(QSizePolicy.Policy.Ignored, QSizePolicy.Policy.Fixed)
        label.setStyleSheet(_bottom_mode_style(None))
        label.setText("")
        label.hide()
        window._dotfiles_bottom_mode_line = label
    _bottom_mode_by_status[window.status] = label
    return label

def _install_bottom_mode_line(window):
    line = _ensure_bottom_mode_line(window)
    window._vbox.removeWidget(line)
    line.setParent(window)
    line.setFixedHeight(_bottom_mode_line_height(window))
    _place_bottom_mode_line(window)
    if not line.text():
        line.hide()
    return line


def _place_bottom_mode_line(window):
    line = getattr(window, "_dotfiles_bottom_mode_line", None)
    if line is None:
        return
    height = _bottom_mode_line_height(window)
    width = min(window.width(), line.sizeHint().width())
    line.setGeometry(0, max(0, window.height() - height), width, height)
    line.raise_()


def _bottom_mode_line_height(window):
    if window.status.parent() is window.tabbed_browser.widget:
        return _below_tab_status_height(window.tabbed_browser.widget, window.status)
    return window.status.sizeHint().height()


INBOX_TITLE = "Plannotator Inbox"


def _is_inbox_tab(tab):
    if tab is None:
        return False
    title = (tab.title() or "").strip()
    return title == INBOX_TITLE or title.endswith(f" · {INBOX_TITLE}")


def _current_tab_for_window(win_id):
    try:
        tabbed_browser = objreg.get(
            "tabbed-browser", default=None, scope="window", window=win_id
        )
    except objreg.RegistryUnavailableError:
        return None
    if tabbed_browser is None:
        return None
    return tabbed_browser.widget.currentWidget()


def _current_tab_for_status(status):
    win_id = getattr(status, "_win_id", None)
    if win_id is None:
        return None
    return _current_tab_for_window(win_id)


def _should_hide_bottom_mode_line(active, tab):
    return active and _is_inbox_tab(tab)


def _set_bottom_mode_line(status, mode, active):
    label = _bottom_mode_by_status.get(status)
    if label is None:
        return
    if _should_hide_bottom_mode_line(active, _current_tab_for_status(status)):
        label.hide()
        label.setText("")
        return
    text = _bottom_mode_text(mode)
    if active and text:
        label._dotfiles_hide_generation = getattr(label, "_dotfiles_hide_generation", 0) + 1
        status.txt.setText("")
        label.setText(text)
        label.setStyleSheet(_bottom_mode_style(mode))
        label.setFixedHeight(status.height() or status.sizeHint().height())
        _place_bottom_mode_line(label.window())
        label.show()
    elif label.text() == text:
        label.hide()
        label.setText("")

_STATUS_URL_SIDE_PAD = 6

def _collapse_empty_status_prefix_widget(widget):
    empty = not bool(widget.text())
    widget.setVisible(not empty)
    widget.setMinimumWidth(0)
    widget.setMaximumWidth(0 if empty else 16777215)
    widget.updateGeometry()


def _collapse_empty_status_prefix(status):
    _collapse_empty_status_prefix_widget(status.keystring)
    _collapse_empty_status_prefix_widget(status.search_match)
    status._hbox.setContentsMargins(_STATUS_URL_SIDE_PAD, 0, _STATUS_URL_SIDE_PAD, 0)
    status._hbox.setSpacing(0)




_orig_keystring_updated = getattr(
    keystring.KeyString,
    "_dotfiles_orig_on_keystring_updated",
    keystring.KeyString.on_keystring_updated,
)
keystring.KeyString._dotfiles_orig_on_keystring_updated = _orig_keystring_updated


def _on_keystring_updated_with_collapsed_empty(self, mode, keystr):
    _orig_keystring_updated(self, mode, keystr)
    _collapse_empty_status_prefix_widget(self)


keystring.KeyString.on_keystring_updated = _on_keystring_updated_with_collapsed_empty

_orig_search_match_set_match = getattr(
    searchmatch.SearchMatch,
    "_dotfiles_orig_set_match",
    searchmatch.SearchMatch.set_match,
)
searchmatch.SearchMatch._dotfiles_orig_set_match = _orig_search_match_set_match


def _set_match_with_collapsed_empty(self, match):
    _orig_search_match_set_match(self, match)
    _collapse_empty_status_prefix_widget(self)


searchmatch.SearchMatch.set_match = _set_match_with_collapsed_empty

def _statusbar_stack_index(status, hbox):
    for i in range(hbox.count()):
        item = hbox.itemAt(i)
        if item is not None and item.layout() is status._stack:
            return i
    return -1


def _set_status_stretch(status, stretch_index):
    hbox = getattr(status, "_hbox", None)
    if hbox is None:
        return
    for i in range(hbox.count()):
        hbox.setStretch(i, 1 if i == stretch_index else 0)
    hbox.invalidate()
    hbox.activate()
    status.url.updateGeometry()
    status.cmd.updateGeometry()
    status.updateGeometry()


def _stretch_status_url(status):
    hbox = getattr(status, "_hbox", None)
    if hbox is None:
        return

    status.url.show()
    hbox.removeItem(status._stack)
    status.url.setAlignment(Qt.AlignmentFlag.AlignLeft | Qt.AlignmentFlag.AlignVCenter)
    status.url.setContentsMargins(0, 0, 0, 0)

    status.url.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Minimum)
    status.cmd.setSizePolicy(QSizePolicy.Policy.Expanding, QSizePolicy.Policy.Minimum)

    _set_status_stretch(status, hbox.indexOf(status.url))


def _stretch_status_command(status):
    hbox = getattr(status, "_hbox", None)
    if hbox is not None:
        status.url.hide()
        if _statusbar_stack_index(status, hbox) == -1:
            hbox.insertLayout(0, status._stack)
        _set_status_stretch(status, _statusbar_stack_index(status, hbox))


def _status_has_mode_flag(status):
    flags = status._color_flags
    return flags.prompt or flags.insert or flags.command or flags.passthrough or flags.caret is not bar.ColorFlags.CaretMode.off


def _stretch_status_current(status):
    if status._stack.currentWidget() is status.cmd or status.txt.text():
        _stretch_status_command(status)
    else:
        _stretch_status_url(status)


def _install_status_stretch_hooks(status):
    if getattr(status, "_dotfiles_stretch_hooks_installed", False):
        return
    status.cmd.show_cmd.connect(lambda: QTimer.singleShot(0, lambda: _stretch_status_command(status)))
    status.cmd.hide_cmd.connect(lambda: QTimer.singleShot(0, lambda: _stretch_status_url(status)))
    status._dotfiles_stretch_hooks_installed = True


_orig_statusbar_draw_widgets = getattr(
    bar.StatusBar,
    "_dotfiles_orig_draw_widgets",
    bar.StatusBar._draw_widgets,
)
bar.StatusBar._dotfiles_orig_draw_widgets = _orig_statusbar_draw_widgets


def _draw_widgets_with_stretched_url(self):
    _orig_statusbar_draw_widgets(self)
    _install_status_stretch_hooks(self)
    _stretch_status_current(self)
    _collapse_empty_status_prefix(self)


bar.StatusBar._draw_widgets = _draw_widgets_with_stretched_url

_orig_show_cmd_widget = getattr(
    bar.StatusBar,
    "_dotfiles_orig_show_cmd_widget",
    bar.StatusBar._show_cmd_widget,
)
bar.StatusBar._dotfiles_orig_show_cmd_widget = _orig_show_cmd_widget


def _show_cmd_widget_with_stretched_command(self):
    _orig_show_cmd_widget(self)
    QTimer.singleShot(0, lambda: _stretch_status_command(self))


bar.StatusBar._show_cmd_widget = _show_cmd_widget_with_stretched_command

_orig_hide_cmd_widget = getattr(
    bar.StatusBar,
    "_dotfiles_orig_hide_cmd_widget",
    bar.StatusBar._hide_cmd_widget,
)
bar.StatusBar._dotfiles_orig_hide_cmd_widget = _orig_hide_cmd_widget


def _hide_cmd_widget_with_stretched_url(self):
    _orig_hide_cmd_widget(self)
    QTimer.singleShot(0, lambda: _stretch_status_url(self))


bar.StatusBar._hide_cmd_widget = _hide_cmd_widget_with_stretched_url

_orig_set_mode_active = getattr(
    bar.StatusBar,
    "_dotfiles_orig_set_mode_active",
    bar.StatusBar.set_mode_active,
)
bar.StatusBar._dotfiles_orig_set_mode_active = _orig_set_mode_active


def _set_mode_active_with_current_stretch(self, mode, val):
    if mode in (usertypes.KeyMode.insert, usertypes.KeyMode.caret, usertypes.KeyMode.passthrough):
        _orig_set_mode_active(self, mode, False)
        _set_bottom_mode_line(self, mode, val)
        self.txt.setText("")
        _stretch_status_url(self)
        return

    _orig_set_mode_active(self, mode, val)
    if mode in (usertypes.KeyMode.command, usertypes.KeyMode.prompt, usertypes.KeyMode.yesno):
        _stretch_status_current(self)

bar.StatusBar.set_mode_active = _set_mode_active_with_current_stretch

_orig_caret_selection_toggled = getattr(
    bar.StatusBar,
    "_dotfiles_orig_caret_selection_toggled",
    bar.StatusBar.on_caret_selection_toggled,
)
bar.StatusBar._dotfiles_orig_caret_selection_toggled = _orig_caret_selection_toggled


def _on_caret_selection_toggled_with_bottom_line(self, selection_state):
    _orig_caret_selection_toggled(self, selection_state)
    _orig_set_mode_active(self, usertypes.KeyMode.caret, False)
    _set_bottom_mode_line(self, usertypes.KeyMode.caret, True)
    self.txt.setText("")
    _stretch_status_url(self)


bar.StatusBar.on_caret_selection_toggled = _on_caret_selection_toggled_with_bottom_line

def _mainwindow_init_with_url_click(self, *args, **kwargs):
    _install_google_search_view_patch()
    _orig_mainwindow_init(self, *args, **kwargs)
    app = QApplication.instance()
    old_filter = getattr(self.status.url, "_dotfiles_click_filter", None)
    if old_filter is not None and app is not None:
        app.removeEventFilter(old_filter)
    click_filter = _StatusUrlClickFilter(self.win_id, self.status.url, self.status.url)
    if app is not None:
        app.installEventFilter(click_filter)
    self.status.url._dotfiles_click_filter = click_filter
    _disable_hover_url_status(self)
    _install_status_stretch_hooks(self.status)
    _stretch_status_url(self.status)


def _below_tab_status_enabled(window):
    return (
        config.val.statusbar.position == "top"
        and window.tabbed_browser.widget.tabPosition() == QTabWidget.TabPosition.North
    )


class _BelowTabStatusStyle(tabwidget.TabBarStyle):
    def drawControl(self, element, opt, p, widget=None):
        if element == QStyle.ControlElement.CE_TabBarTabShape:
            layouts = self._tab_layout(opt)
            if layouts is not None:
                p.fillRect(opt.rect, opt.palette.window())
                self._draw_indicator(layouts, opt, p)
                return

        super().drawControl(element, opt, p, widget)

    def subElementRect(self, element, option, widget=None):
        rect = super().subElementRect(element, option, widget)
        if widget is not getattr(self, "_dotfiles_tabwidget", None) or element not in (
            QStyle.SubElement.SE_TabWidgetTabPane,
            QStyle.SubElement.SE_TabWidgetTabContents,
        ):
            return rect

        # Vertical tab bars span the full height; using their bottom as an
        # offset would leave no room for the page.
        if widget.tabPosition() != QTabWidget.TabPosition.North:
            return rect

        status = getattr(widget, "_dotfiles_below_tab_status", None)
        if status is None or status.parent() is not widget or not status.isVisible():
            return rect

        tabbar = widget.tabBar()
        tab_bottom = tabbar.geometry().bottom() + 1 if tabbar.isVisible() else 0
        wanted_top = tab_bottom + _below_tab_status_height(widget, status)
        if rect.top() < wanted_top:
            rect.setTop(wanted_top)
        return rect


def _ensure_below_tab_style(tabwidget_):
    if not isinstance(tabwidget_.style(), _BelowTabStatusStyle):
        style = _BelowTabStatusStyle()
        style._dotfiles_tabwidget = tabwidget_
        tabwidget_._dotfiles_below_tab_style = style
        tabwidget_.setStyle(style)


def _place_status_below_tabs(window):
    tabwidget = window.tabbed_browser.widget
    if not _below_tab_status_enabled(window) or window.status.parent() is not tabwidget:
        return

    tabbar = tabwidget.tabBar()
    status_height = _below_tab_status_height(tabwidget, window.status)
    y = tabbar.geometry().bottom() + 1 if tabbar.isVisible() else 0
    window.status.setGeometry(0, y, tabwidget.width(), status_height)
    window.status.raise_()
    tabwidget.setDocumentMode(tabwidget.documentMode())


def _below_tab_status_height(tabwidget, status):
    tabbar = tabwidget.tabBar()
    return tabbar.sizeHint().height()


class _BelowTabStatusRelayoutFilter(QObject):
    def __init__(self, window, parent=None):
        super().__init__(parent)
        self._window = window
        self._pending = False

    def eventFilter(self, watched, event):
        if event.type() in (QEvent.Type.Resize, QEvent.Type.Show, QEvent.Type.Hide):
            if not self._pending:
                self._pending = True
                QTimer.singleShot(0, self._relayout)
        return False

    def _relayout(self):
        self._pending = False
        _place_status_below_tabs(self._window)
        _place_bottom_mode_line(self._window)


def _install_below_tab_relayout_filter(window):
    tabwidget = window.tabbed_browser.widget
    old_filter = getattr(tabwidget, "_dotfiles_below_tab_filter", None)
    if old_filter is not None:
        tabwidget.removeEventFilter(old_filter)
        window.removeEventFilter(old_filter)
        tabwidget.tabBar().removeEventFilter(old_filter)

    relayout_filter = _BelowTabStatusRelayoutFilter(window, tabwidget)
    tabwidget.installEventFilter(relayout_filter)
    window.installEventFilter(relayout_filter)
    tabwidget.tabBar().installEventFilter(relayout_filter)
    tabwidget._dotfiles_below_tab_filter = relayout_filter


_orig_add_widgets = getattr(
    mainwindow.MainWindow,
    "_dotfiles_orig_add_widgets",
    mainwindow.MainWindow._add_widgets,
)
mainwindow.MainWindow._dotfiles_orig_add_widgets = _orig_add_widgets


class _TabPositionRelayout(QObject):
    # Windows already bound _on_config_changed in __init__, so listen per
    # window instead of replacing that slot.
    def __init__(self, window):
        super().__init__(window)
        self._window = window

    def config_changed(self, option):
        if option == "tabs.position":
            _add_widgets_with_below_tab_status(self._window)


def _add_widgets_with_below_tab_status(self):
    _install_temp_window_close_patch()
    if getattr(self, "_dotfiles_tab_position_relayout", None) is None:
        relayout = _TabPositionRelayout(self)
        config.instance.changed.connect(relayout.config_changed)
        self._dotfiles_tab_position_relayout = relayout

    if not _below_tab_status_enabled(self):
        if self.status.parent() is not self:
            self.status.setParent(self)
        _orig_add_widgets(self)
        # setParent() hides the widget; adding it back to the layout does not
        # show it again.
        self.status.show()
        return

    _orig_add_widgets(self)
    _install_bottom_mode_line(self)
    self._vbox.removeWidget(self.status)
    tabwidget = self.tabbed_browser.widget
    self.status.setParent(tabwidget)
    tabwidget._dotfiles_below_tab_status = self.status
    _ensure_below_tab_style(tabwidget)
    self.status.show()
    _install_below_tab_relayout_filter(self)
    _place_status_below_tabs(self)


mainwindow.MainWindow._add_widgets = _add_widgets_with_below_tab_status


_orig_update_overlay_geometry = getattr(
    mainwindow.MainWindow,
    "_dotfiles_orig_update_overlay_geometry",
    mainwindow.MainWindow._update_overlay_geometry,
)
mainwindow.MainWindow._dotfiles_orig_update_overlay_geometry = _orig_update_overlay_geometry


def _update_overlay_geometry_with_reparented_status(self, widget, centered, padding):
    if not (
        config.val.statusbar.position == "top"
        and self.status.parent() is self.tabbed_browser.widget
        and self.tabbed_browser.widget.tabPosition() == QTabWidget.TabPosition.North
    ):
        _orig_update_overlay_geometry(self, widget, centered, padding)
        return

    if not widget.isVisible():
        return

    if widget.sizePolicy().horizontalPolicy() == QSizePolicy.Policy.Expanding:
        width = self.width() - 2 * padding
        height = widget.heightForWidth(width) if widget.hasHeightForWidth() else widget.sizeHint().height()
        left = padding
    else:
        size_hint = widget.sizeHint()
        width = min(size_hint.width(), self.width() - 2 * padding)
        height = size_hint.height()
        left = (self.width() - width) // 2 if centered else 0
    if "completion" in type(widget).__module__:
        height += 3

    top = self.status.mapTo(self, self.status.rect().bottomLeft()).y() + 1
    bottom = qtutils.check_overflow(top + height, "int", fatal=False)
    rect = QRect(
        QPoint(left, top),
        QPoint(left + width, min(self.height() - 20, bottom)),
    )
    if rect.isValid():
        widget.setGeometry(rect)
        if "completion" in type(widget).__module__:
            line = getattr(widget, "_dotfiles_bottom_separator", None)
            if line is None:
                line = QLabel(widget)
                line.setStyleSheet("background-color: #2E3440;")
                widget._dotfiles_bottom_separator = line
            widget.setViewportMargins(0, 0, 0, 3)
            line.setGeometry(0, widget.height() - 3, widget.width(), 3)
            line.show()
            line.raise_()


mainwindow.MainWindow._update_overlay_geometry = _update_overlay_geometry_with_reparented_status


mainwindow.MainWindow.__init__ = _mainwindow_init_with_url_click








def _align_existing_status_urls():
    app = QApplication.instance()
    if app is None:
        return
    for widget in app.allWidgets():
        if getattr(widget, "url", None) is not None and getattr(widget, "_hbox", None) is not None:
            _stretch_status_current(widget)
            _collapse_empty_status_prefix(widget)
        if getattr(widget, "status", None) is not None and getattr(widget, "tabbed_browser", None) is not None:
            _disable_hover_url_status(widget)
            _install_bottom_mode_line(widget)
            # A config-source can land while the status is still parented to
            # the tabwidget; re-add it so tabs.position is honoured now.
            _add_widgets_with_below_tab_status(widget)


_align_existing_status_urls()
QTimer.singleShot(0, _align_existing_status_urls)


def _install_show_maximized():
    current = mainwindow.MainWindow.show
    wrapper = getattr(current, "_dotfiles_maximize_wrapper", False)
    if wrapper:
        mainwindow.MainWindow.show = current._dotfiles_original
        current = mainwindow.MainWindow.show
    original = current

    def _show_maximized_on_first_show(self, *args, **kwargs):
        if getattr(self, "_dotfiles_initial_show_done", False):
            return original(self, *args, **kwargs)
        self._dotfiles_initial_show_done = True
        self.showMaximized()

    _show_maximized_on_first_show._dotfiles_maximize_wrapper = True
    _show_maximized_on_first_show._dotfiles_original = original
    mainwindow.MainWindow.show = _show_maximized_on_first_show


_install_show_maximized()


_orig_mode_leave = getattr(modeman.ModeManager, "_dotfiles_orig_leave", modeman.ModeManager.leave)
modeman.ModeManager._dotfiles_orig_leave = _orig_mode_leave


def _trace_insert_mode_leave(self, mode, reason=None, maybe=False):
    if mode == usertypes.KeyMode.insert and self.mode == mode:
        log.modes.warning("DOTFILES_INSERT_LEAVE win=%s reason=%s", self._win_id, reason)
    return _orig_mode_leave(self, mode, reason, maybe)


modeman.ModeManager.leave = _trace_insert_mode_leave


def _current_site_search_url(text, host):
    from urllib.parse import quote_plus
    host = host.removeprefix("www.")
    query = f"site:{host}"
    if text:
        query += f" {text}"
    return "https://www.google.com/search?q=" + quote_plus(query)


def _open_current_site_search(win_id, text, host):
    tabbed_browser = objreg.get("tabbed-browser", scope="window", window=win_id)
    tabbed_browser.tabopen(
        QUrl(_current_site_search_url(text, host)), background=False, related=True
    )


def _duckduckgo_search_url(text):
    from urllib.parse import quote_plus
    return "https://duckduckgo.com/?q=" + quote_plus(text)


def _open_duckduckgo_search(win_id, text):
    tabbed_browser = objreg.get("tabbed-browser", scope="window", window=win_id)
    tabbed_browser.tabopen(
        QUrl(_duckduckgo_search_url(text)), background=False, related=True
    )


def _google_search_url(text):
    from urllib.parse import quote_plus
    return "https://www.google.com/search?q=" + quote_plus(text)


def _open_google_search(win_id, text):
    tabbed_browser = objreg.get("tabbed-browser", scope="window", window=win_id)
    tabbed_browser.tabopen(
        QUrl(_google_search_url(text)), background=False, related=True
    )


def _menu_action_text(action):
    text = action.text
    return text() if callable(text) else text


def _connect_current_site_action(action, win_id, host, text):
    action.setEnabled(bool(host))
    action.triggered.connect(
        lambda checked=False, win_id=win_id, text=text, host=host:
            _open_current_site_search(win_id, text, host)
    )


def _insert_current_site_action(menu, before_action, win_id, host):
    action = menu.addAction("Search Current Site")
    menu.removeAction(action)
    menu.insertAction(before_action, action)
    menu.insertSeparator(action)
    menu.insertSeparator(before_action)
    _connect_current_site_action(action, win_id, host, "")


def _augment_context_menu(menu, request, win_id, host=""):
    """Extend the standard context menu without replacing its built-ins."""
    selected_text = request.selectedText().strip() if request is not None else ""
    if selected_text:
        menu.addSeparator()
        current_site_action = menu.addAction("Search Current Site")
        _connect_current_site_action(current_site_action, win_id, host, selected_text)
        duckduckgo_action = menu.addAction("Search DuckDuckGo")
        duckduckgo_action.triggered.connect(
            lambda checked=False, win_id=win_id, text=selected_text:
                _open_duckduckgo_search(win_id, text)
        )
        google_action = menu.addAction("Search Google")
        google_action.triggered.connect(
            lambda checked=False, win_id=win_id, text=selected_text:
                _open_google_search(win_id, text)
        )
        return True

    view_source_action = next(
        (action for action in menu.actions()
         if _menu_action_text(action) == "View page source"),
        None,
    )
    if view_source_action is None:
        return False
    _insert_current_site_action(menu, view_source_action, win_id, host)
    return True


def _google_context_menu(view):
    """Extended standard context menu, or None to keep the default one."""
    if config.val.input.mouse.rocker_gestures:
        return None
    request = view.lastContextMenuRequest()
    if request is not None:
        log.misc.debug(
            "DOTFILES_CTM sel=%r link=%r editable=%s media=%s",
            request.selectedText(), request.linkUrl(),
            request.isContentEditable(), request.mediaType(),
        )
    menu = view.createStandardContextMenu()
    if menu is None:
        return None
    _augment_context_menu(menu, request, view._win_id, view.url().host())
    return menu

# QWebEngineView assembles and exec()s its context menu entirely inside the
# C++ contextMenuEvent, from per-context data the renderer supplies (link/
# page/selection/editable). Overriding contextMenuEvent on a subclass is the
# documented way to extend that menu (Qt's own Simple Browser example); an
# app-level event filter cannot do it: exec'ing createStandardContextMenu()
# there runs outside the menu machinery and yields a bare Copy-only menu.


def _install_google_search_view_patch():
    """Swap in a WebEngineView subclass extending the context menu.

    Runs at MainWindow construction, NOT at config load: qutebrowser deletes
    from sys.modules every module imported while config.py executes
    (configfiles._sys_modules_cleanup, cleanup_after_config), and the later
    re-import during app init would silently resurrect stock classes.
    """
    from qutebrowser.browser.webengine import webview as _fresh_webview

    base = _fresh_webview.WebEngineView
    if getattr(base, "_dotfiles_google_search", False):
        return

    class _GoogleSearchWebEngineView(base):
        def contextMenuEvent(self, ev):
            if config.val.input.mouse.rocker_gestures:
                super().contextMenuEvent(ev)
                return
            menu = self.createStandardContextMenu()
            if menu is None:
                super().contextMenuEvent(ev)
                return
            request = self.lastContextMenuRequest()
            _augment_context_menu(menu, request, self._win_id, self.url().host())
            menu.exec(ev.globalPos())

    _GoogleSearchWebEngineView._dotfiles_google_search = True
    _fresh_webview.WebEngineView = _GoogleSearchWebEngineView
