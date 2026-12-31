"""Days the recorder no longer has: fetched from GitHub when they are asked for.

custom_components/home_ai/nightly/jobs/history_days.py puts every finished day on the branch ha-history as one small database with the recorder's own table
and column names, so the queries of timeline.py work on it. The file of a day comes over in about a second, stays in
.history_cache until the nightly clean-up deletes that folder, and is only read.

Websocket command ``aether_opaline/day_history``: start_time, end_time, entity_ids, no_attributes as in history/history_during_period,
and the same answer ({entity_id: [{"s", "a", "lu", "lc"?}]}, first row = the state at the start), for days before cutoff().
"""

from __future__ import annotations

import json
import logging
import lzma
import os
import sqlite3
import subprocess
import threading
import time
from collections.abc import Callable
from datetime import date, timedelta

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)
BRANCH = "ha-history"
CACHE = ".history_cache"
KEEP_DAYS = 2  # as in history_days.py: today and yesterday are always complete in the recorder
RETRY = 600  # seconds before asking GitHub again for a day it did not have
_LOCK = threading.Lock()  # one fetch at a time; a date range asks for many days at once
_missing: dict[str, float] = {}


def cutoff() -> float:
    """Days before this moment come from GitHub."""
    return (dt_util.start_of_local_day() - timedelta(days=KEEP_DAYS - 1)).timestamp()


def _midnight(day: date) -> float:
    return dt_util.start_of_local_day(day).timestamp()


def split(t0: float, t1: float) -> list[tuple[float, float, date | None]]:
    """The range in parts: one per archived day, and one for all the recorder has (day None)."""
    parts, edge = [], cutoff()
    while t0 < min(t1, edge):
        day = dt_util.as_local(dt_util.utc_from_timestamp(t0)).date()
        end = min(t1, _midnight(day + timedelta(days=1)))
        parts.append((t0, end, day))
        t0 = end
    if t0 < t1:
        parts.append((t0, t1, None))
    return parts


def _git(cwd: str, root: str, *args: str) -> bytes:
    env = dict(os.environ, GIT_TERMINAL_PROMPT="0", GIT_SSH_COMMAND=f"ssh -i {root}/.ssh/id_ed25519 -o IdentitiesOnly=yes "
               f"-o UserKnownHostsFile={root}/.ssh/known_hosts -o ConnectTimeout=10 -o BatchMode=yes")
    return subprocess.run(["git", "-C", cwd, *args], env=env, timeout=40, check=True, capture_output=True).stdout


def _fetch(root: str, day: date, target: str) -> bool:
    repo, path = os.path.join(root, CACHE, "repo"), f"history/{day:%Y}/{day:%Y-%m-%d}.db.xz"
    if not os.path.isdir(os.path.join(repo, ".git")):
        url = _git(root, root, "remote", "get-url", "origin").decode().strip()
        os.makedirs(repo, exist_ok=True)
        _git(repo, root, "init", "-q")
        for args in (("remote", "add", "origin", url), ("config", "remote.origin.promisor", "true"),
                     ("config", "remote.origin.partialclonefilter", "blob:none")):
            _git(repo, root, *args)
    ref = f"refs/remotes/origin/{BRANCH}"

    def there() -> bool:
        try:
            return bool(_git(repo, root, "ls-tree", ref, path).strip())
        except subprocess.CalledProcessError:
            return False  # nothing fetched yet
    if not there():
        _git(repo, root, "fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", f"+refs/heads/{BRANCH}:{ref}")
        if not there():
            return False
    data = lzma.decompress(_git(repo, root, "show", f"{ref}:{path}"))
    with open(target + ".tmp", "wb") as out:
        out.write(data)
    os.replace(target + ".tmp", target)
    return True


def open_day(root: str, day: date) -> sqlite3.Connection | None:
    """The database of that day, or None when GitHub has none or can't be reached. Blocking."""
    path = os.path.join(root, CACHE, f"{day}.db")
    with _LOCK:
        if not os.path.exists(path):
            if _missing.get(path, 0) > time.time():
                return None
            try:
                found = _fetch(root, day, path)
            except (OSError, subprocess.SubprocessError, lzma.LZMAError) as err:
                _LOGGER.warning("History of %s could not be fetched from GitHub: %s", day, (getattr(err, "stderr", b"") or b"").decode(errors="replace").strip()[:300] or err)
                _missing[path] = time.time() + 30
                return None
            if not found:
                _missing[path] = time.time() + RETRY
                return None
        return sqlite3.connect(f"file:{path}?mode=ro", uri=True)


def query(con: sqlite3.Connection) -> Callable[[str, dict], list]:
    """q(sql, params) as timeline.fetch wants it."""
    return lambda sql, params: con.execute(sql, params).fetchall()


def contexts(con: sqlite3.Connection) -> dict[str, list]:
    """The automation runs of that day, as timeline.py remembers them."""
    return {k: json.loads(v) for k, v in con.execute("SELECT id, run FROM contexts")}


def day_history(root: str, t0: float, t1: float, ids: list[str], attrs: bool) -> dict:
    out: dict[str, list] = {}
    for start, end, day in split(t0, t1):
        con = open_day(root, day) if day else None
        if con is None:
            continue
        try:
            for eid in ids:
                rows = con.execute(
                    "SELECT s.state, s.last_updated_ts, s.last_changed_ts, a.shared_attrs FROM states s JOIN states_meta m USING(metadata_id) "
                    "LEFT JOIN state_attributes a USING(attributes_id) WHERE m.entity_id = ? AND s.last_updated_ts < ? ORDER BY s.last_updated_ts",
                    (eid, end)).fetchall()
                before = [r for r in rows if r[1] < start][-1:] if eid not in out else []
                for state, updated, changed, shared in [*before, *(r for r in rows if r[1] >= start)]:
                    row = {"s": state, "a": json.loads(shared or "{}") if attrs else {}, "lu": max(updated, start)}
                    if changed and changed != updated:
                        row["lc"] = changed
                    out.setdefault(eid, []).append(row)
        finally:
            con.close()
    return out


@websocket_api.websocket_command({
    vol.Required("type"): "aether_opaline/day_history",
    vol.Required("start_time"): str,
    vol.Required("end_time"): str,
    vol.Required("entity_ids"): vol.All([str], vol.Length(min=1, max=500)),
    vol.Optional("no_attributes", default=False): bool,
    vol.Optional("minimal_response"): bool,
    vol.Optional("significant_changes_only"): bool,
})
@websocket_api.async_response
async def _ws_day_history(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    start, end = (dt_util.parse_datetime(msg[k]) for k in ("start_time", "end_time"))
    if start is None or end is None or not 0 < (end - start).total_seconds() <= 32 * 86400:
        connection.send_error(msg["id"], "invalid_range", "end_time must be after start_time, at most 32 days")
        return
    connection.send_result(msg["id"], await hass.async_add_executor_job(
        day_history, hass.config.path(), start.timestamp(), end.timestamp(), msg["entity_ids"], not msg["no_attributes"]))


def async_setup_days(hass: HomeAssistant) -> None:
    if hass.data.get(f"{__name__}.ready"):
        return
    hass.data[f"{__name__}.ready"] = True
    websocket_api.async_register_command(hass, _ws_day_history)
