"""History older than the recorder, for the dashboard's day-by-day activity lists.

Websocket command ``aether_opaline/history_archive``: {"type": ..., "kind": "activity"|"climate"|"ps4"|"door", "month"?: "YYYY-MM"}
-> {"rows": [...], "source": "github"|"local"}. Reads www/<kind>_history/<kind>_history.json as it is on
GitHub (origin/main, pushed weekly by scripts/Energy/energy_history.py); the local copy if that fails.
With "month" only that month is returned. The answer never waits for GitHub: it comes from the last fetched copy and
the fetch runs in the background.
"""

from __future__ import annotations

import json
import logging
import os
import subprocess
import time

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)
_KINDS = ("activity", "climate", "ps4", "door")
_FETCH_EVERY = 600  # seconds; a date range asks for many days at once, fetch only once
_STATE = "aether_opaline_archive"


def _fetch(root: str) -> None:
    env = dict(os.environ, GIT_SSH_COMMAND=f"ssh -i {root}/.ssh/id_ed25519 -o IdentitiesOnly=yes "
               f"-o UserKnownHostsFile={root}/.ssh/known_hosts -o ConnectTimeout=10 -o BatchMode=yes")
    subprocess.run(["git", "-C", root, "fetch", "origin", "main"], env=env, timeout=40, check=True,
                   capture_output=True)


def _read(root: str, kind: str) -> tuple[list, str]:
    path = f"www/{kind}_history/{kind}_history.json"
    try:
        got = subprocess.run(["git", "-C", root, "show", f"origin/main:{path}"], capture_output=True,
                             timeout=15, check=True)
        return json.loads(got.stdout), "github"
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    try:
        with open(os.path.join(root, path), encoding="utf-8") as fh:
            return json.load(fh), "local"
    except (OSError, ValueError):
        return [], "local"


async def _refresh(hass: HomeAssistant, root: str) -> None:
    try:
        await hass.async_add_executor_job(_fetch, root)
    except (OSError, subprocess.SubprocessError) as err:
        _LOGGER.warning("history archive: GitHub fetch failed, using the last copy: %s", err)


@websocket_api.websocket_command({
    vol.Required("type"): "aether_opaline/history_archive",
    vol.Required("kind"): vol.In(_KINDS),
    vol.Optional("month"): vol.Match(r"^\d{4}-\d{2}$"),
})
@websocket_api.async_response
async def _ws_archive(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    state = hass.data[_STATE]
    root = hass.config.path()
    if time.monotonic() - state["at"] > _FETCH_EVERY:
        state["at"] = time.monotonic()
        hass.async_create_background_task(_refresh(hass, root), "aether_opaline archive fetch")
    rows, source = await hass.async_add_executor_job(_read, root, msg["kind"])
    rows = rows if isinstance(rows, list) else []
    if "month" in msg:
        rows = [r for r in rows if str(r.get("day", "")).startswith(msg["month"])]
    connection.send_result(msg["id"], {"rows": rows, "source": source})


def async_setup_archive(hass: HomeAssistant) -> None:
    if _STATE in hass.data:
        return
    hass.data[_STATE] = {"at": float("-inf")}
    websocket_api.async_register_command(hass, _ws_archive)
