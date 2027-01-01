# Documentation:
#   qute://help/configuring.html
#   qute://help/settings.html

config = config
c = c

config.load_autoconfig()


import importlib
from modules import base as base

importlib.reload(base)
config.source("modules/qutebrowser_patches.py")


config.source("modules/headers.py")
config.source("modules/settings.py")
config.source("modules/theme.py")
config.source("modules/urls.py")
config.source("modules/aliases.py")
config.source("modules/bindings.py")
config.source("modules/locale.py")
config.source("modules/session_autosave.py")
config.source("modules/live_tabs.py")

from modules.keymap import run_default_generator

run_default_generator(config)
