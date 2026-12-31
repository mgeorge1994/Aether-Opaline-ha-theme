"""Aether Opaline: glass theme + animated gradient + the Aether Opaline dashboard.

On setup it
- copies themes/aether_opaline.yaml into <config>/themes and reloads themes;
- redirects the dashboard's old URL /hacasa-nova/... to /aether-opaline/... (kiosk browsers
  still have the old URL saved);
- serves www/* under /aether_opaline/ and loads aether-opaline-bg-early.js on every page (like extra_module_url);
- registers the websocket command aether_opaline/timeline (timeline.py: who changed the thermostat /
  hot water / AC, for the modals' Timeline tab and the weekly climate_history archive);
- registers the dashboard scripts (aether-opaline card, auto-room, energy charts, guest modal, tv nav)
  as Lovelace resources, unless a resource with the same file name already exists (so an existing
  /local/... install is left exactly as it is and nothing loads twice).
"""
from __future__ import annotations

import logging
import shutil
from pathlib import Path

from aiohttp import web

from homeassistant.components.frontend import add_extra_js_url
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant

DOMAIN = "aether_opaline"
VERSION = "3.0.269"
_LOGGER = logging.getLogger(__name__)
_HERE = Path(__file__).parent
_BASE = "/aether_opaline"

# (file, resource type): loaded in this order
_RESOURCES = [
    ("aether-opaline.js", "module"),
    ("aether-opaline-auto-room.js", "module"),
    ("hcn-energy-chart.js", "module"),
    ("hc-guest-mode-modal.js", "module"),
    ("tvnav.js", "module"),
]


class _OldDashboardRedirect(HomeAssistantView):
    """/hacasa-nova[/view][?query] -> /aether-opaline[/view][?query] (dashboard was renamed)."""

    url = "/hacasa-nova"
    extra_urls = ["/hacasa-nova/{tail:.*}"]
    name = "aether_opaline:old_dashboard_redirect"
    requires_auth = False  # it only redirects; the target page does its own auth

    async def get(self, request: web.Request, tail: str = "") -> web.Response:
        target = "/aether-opaline" + (f"/{tail}" if tail else "")
        if request.query_string:
            target += "?" + request.query_string
        raise web.HTTPFound(target)


def _install_theme(hass: HomeAssistant) -> bool:
    src = _HERE / "themes" / "aether_opaline.yaml"
    dst_dir = Path(hass.config.path("themes"))
    dst_dir.mkdir(exist_ok=True)
    dst = dst_dir / "aether_opaline.yaml"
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
        items = list(resources.async_items())
        existing = [str(i.get("url", "")).split("?")[0] for i in items]
        for name, res_type in _RESOURCES:
            ours = [i for i in items if str(i.get("url", "")).split("?")[0] == f"{_BASE}/{name}"]
            if ours:  # our own resource: keep its cache-busting version current
                for i in ours:
                    if i["url"] != f"{_BASE}/{name}?v={VERSION}":
                        await resources.async_update_item(i["id"], {"url": f"{_BASE}/{name}?v={VERSION}"})
                continue
            if any(u.endswith("/" + name) for u in existing):
                _LOGGER.debug("%s already registered elsewhere, leaving it alone", name)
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
    # glob() lists a directory: run it in the executor (HA flagged it as a blocking call in the event loop)
    files = await hass.async_add_executor_job(lambda: sorted((_HERE / "www").glob("*.js")))
    await hass.http.async_register_static_paths(
        [StaticPathConfig(f"{_BASE}/{f.name}", str(f), False) for f in files]
    )
    add_extra_js_url(hass, f"{_BASE}/aether-opaline-bg-early.js?v={VERSION}")
    if not hass.data.get(f"{DOMAIN}_redirect"):  # routes can't be removed, so register once
        hass.http.register_view(_OldDashboardRedirect)
        hass.data[f"{DOMAIN}_redirect"] = True
    if await hass.async_add_executor_job(_install_theme, hass):
        if hass.services.has_service("frontend", "reload_themes"):
            await hass.services.async_call("frontend", "reload_themes", blocking=True)
    await _register_resources(hass)
    try:  # the Timeline tab is optional: a failure here must not take the dashboard files down
        from .timeline import async_setup_timeline

        await async_setup_timeline(hass)
    except Exception:  # noqa: BLE001
        _LOGGER.warning("Timeline websocket command not registered", exc_info=True)
    try:  # days the recorder no longer has, fetched from GitHub
        from .days import async_setup_days

        async_setup_days(hass)
    except Exception:  # noqa: BLE001
        _LOGGER.warning("Day history websocket command not registered", exc_info=True)
    try:  # history older than the recorder (GitHub archive); the lists fall back to the local files
        from .archive import async_setup_archive

        async_setup_archive(hass)
    except Exception:  # noqa: BLE001
        _LOGGER.warning("History archive websocket command not registered", exc_info=True)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    return True  # URLs and resources stay until the next restart / manual removal
