"""Aether Opaline: installs the HaCasa Glass theme and loads its gradient script.

- copies themes/hacasa_glass.yaml into <config>/themes (the theme then shows up in the profile)
- serves www/hacasa-bg-early.js and adds it to the frontend, like `extra_module_url` would
The script guards against loading twice, so keeping your own extra_module_url entry is harmless.
"""
from __future__ import annotations

import logging
import shutil
from pathlib import Path

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

DOMAIN = "aether_opaline"
_LOGGER = logging.getLogger(__name__)
_HERE = Path(__file__).parent
_URL = "/aether_opaline/hacasa-bg-early.js"


def _install_theme(hass: HomeAssistant) -> bool:
    src = _HERE / "themes" / "hacasa_glass.yaml"
    dst_dir = Path(hass.config.path("themes"))
    dst_dir.mkdir(exist_ok=True)
    dst = dst_dir / "hacasa_glass.yaml"
    if dst.exists() and dst.read_bytes() == src.read_bytes():
        return False
    shutil.copyfile(src, dst)
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    await hass.http.async_register_static_paths(
        [StaticPathConfig(_URL, str(_HERE / "www" / "hacasa-bg-early.js"), False)]
    )
    add_extra_js_url(hass, f"{_URL}?v={_VERSION}")
    if await hass.async_add_executor_job(_install_theme, hass):
        if hass.services.has_service("frontend", "reload_themes"):
            await hass.services.async_call("frontend", "reload_themes", blocking=True)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True  # the script URL and theme file stay until the next restart / manual removal


_VERSION = "1.0.1"
