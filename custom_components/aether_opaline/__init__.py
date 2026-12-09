"""Aether Opaline: HaCasa Glass theme + animated gradient + the patched HaCasa dashboard.

On setup it
- copies themes/hacasa_glass.yaml into <config>/themes and reloads themes;
- serves www/* under /aether_opaline/ and loads hacasa-bg-early.js on every page (like extra_module_url);
- registers the dashboard scripts (patched hacasa-nova card, auto-room, energy charts, guest modal, tv nav)
  as Lovelace resources, unless a resource with the same file name already exists (so an existing
  /local/... install is left exactly as it is and nothing loads twice).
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
VERSION = "1.1.0"
_LOGGER = logging.getLogger(__name__)
_HERE = Path(__file__).parent
_BASE = "/aether_opaline"

# (file, resource type): loaded in this order
_RESOURCES = [
    ("hacasa-nova.js", "module"),
    ("hacasa-auto-room.js", "module"),
    ("hcn-energy-chart.js", "module"),
    ("hc-guest-mode-modal.js", "module"),
    ("tvnav.js", "module"),
]


def _install_theme(hass: HomeAssistant) -> bool:
    src = _HERE / "themes" / "hacasa_glass.yaml"
    dst_dir = Path(hass.config.path("themes"))
    dst_dir.mkdir(exist_ok=True)
    dst = dst_dir / "hacasa_glass.yaml"
    if dst.exists() and dst.read_bytes() == src.read_bytes():
        return False
    shutil.copyfile(src, dst)
    return True


async def _register_resources(hass: HomeAssistant) -> None:
    """Add the dashboard scripts to Lovelace resources (storage mode only)."""
    try:
        from homeassistant.components.lovelace.const import LOVELACE_DATA

        resources = hass.data[LOVELACE_DATA].resources
        if not getattr(resources, "loaded", True):
            await resources.async_load()
            resources.loaded = True
        existing = [str(i.get("url", "")).split("?")[0] for i in resources.async_items()]
        for name, res_type in _RESOURCES:
            if any(u.endswith("/" + name) for u in existing):
                _LOGGER.debug("%s already registered, leaving it alone", name)
                continue
            await resources.async_create_item(
                {"res_type": res_type, "url": f"{_BASE}/{name}?v={VERSION}"}
            )
    except Exception:  # noqa: BLE001  (YAML-mode resources or a changed HA API)
        _LOGGER.warning(
            "Could not register the dashboard resources automatically; add the files under %s/ "
            "in Settings > Dashboards > Resources",
            _BASE,
            exc_info=True,
        )


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    files = sorted((_HERE / "www").glob("*.js"))
    await hass.http.async_register_static_paths(
        [StaticPathConfig(f"{_BASE}/{f.name}", str(f), False) for f in files]
    )
    add_extra_js_url(hass, f"{_BASE}/hacasa-bg-early.js?v={VERSION}")
    if await hass.async_add_executor_job(_install_theme, hass):
        if hass.services.has_service("frontend", "reload_themes"):
            await hass.services.async_call("frontend", "reload_themes", blocking=True)
    await _register_resources(hass)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True  # URLs and resources stay until the next restart / manual removal
