"""Change timeline for the dashboard's thermostat / AC modals (Timeline tab).

Websocket command ``aether_opaline/timeline``:
    {"type": "aether_opaline/timeline", "start_time": <epoch s>, "end_time": <epoch s>,
     "sources": {entity_id: {field: how}}}
  how = "state" (the state), "power" (state is not off/standby) or "attr:a,b" (first numeric attribute).
  Example (thermostat): {"climate.termostat": {"power": "power", "temp": "attr:temperature"},
                         "sensor.heating_control": {"mode": "state"}}
Returns {"rows": [{"t": epoch s, "who": str, "by": "user"|"automation"|"unknown", <fields>...}]},
one row per change of the combined fields (restarts, unavailable and attribute noise are dropped).

Data comes from the recorder (the same states the history API serves) plus each state's context:
  user_id                       -> that user's person name (or user name)          by=user
                                   (a system account such as Supervisor counts as automation)
  context of an automation run  -> the automation's name (automation_triggered events this
                                   integration remembers, and HA's automation traces)   by=automation
  other service-call context    -> "Automation"                                       by=automation
  nothing (device push, ...)    -> a resolvable context of the same entities in the 60 s before (its time is
                                   returned as "cause"), else "Unknown"                                      by=unknown
A row made by a remembered automation run also has "run": the time that run was triggered, and "src": what triggered it
("state of sensor.x", "time", "event 'type'"), when known.

Websocket command ``aether_opaline/trigger_runs`` {entity_ids, start_time, end_time}: which automations these entities
trigger, found in the automations' own triggers (state / event / device), so a new automation needs no list anywhere.
Returns {"automations": [entity_id], "runs": [{"t", "cause", "entity", "event", "entity_id", "name"}]}:
  t = when it ran, cause = when its trigger happened (earlier than t for a trigger with "for"),
  entity = the triggering entity (None: a bus event, or a run remembered before this was stored),
  event = True: a bus event of the entities' integration; None: not known, the automation has such a trigger.
The archive of scripts/Energy/energy_history.py (www/climate_history/) calls this same command.
Both commands also answer for days the recorder no longer has: those come from GitHub (days.py).
"""
from __future__ import annotations

import json
import logging
import re
import time
from typing import Any, Callable

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.storage import Store

from . import days

_LOGGER = logging.getLogger(__name__)
DOMAIN = "aether_opaline"
_DATA = f"{DOMAIN}_timeline"
_KEEP = 4 * 86400  # automation contexts kept a bit longer than the recorder's 2 days; older ones are in the day files (days.py)
_BAD = ("unavailable", "unknown", "", None)
_OFF = ("off", "standby")
_LOOKBACK = 60  # s: a device push without context takes the context of a change just before it (Wi-Fi bulbs: 30+ s)
_MERGE = 10  # s: a mode change and a temperature change by the same actor this close together are one row
_B32 = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"


def _ulid(b: bytes | None) -> str | None:
    """context_id_bin (16 bytes) -> the ULID string HA uses for Context.id."""
    if not b:
        return None
    if len(b) != 16:
        return b.hex()
    n = int.from_bytes(b, "big")
    return "".join(_B32[(n >> (5 * i)) & 31] for i in range(25, -1, -1))


# ------------------------------------------------------------------ recorder (executor) --------------
_COLS = """m.entity_id, s.state, a.shared_attrs, s.last_updated_ts,
  s.context_id_bin, s.context_user_id_bin, s.context_parent_id_bin
FROM states s JOIN states_meta m ON s.metadata_id = m.metadata_id
LEFT JOIN state_attributes a ON s.attributes_id = a.attributes_id"""


def fetch(q: Callable[[str, dict], list], ids: list[str], t0: float, t1: float) -> dict:
    """Raw rows for build(). q(sql, params) runs a read-only query and returns tuples."""
    p = {f"e{i}": e for i, e in enumerate(ids)}
    inn = ", ".join(f":e{i}" for i in range(len(ids)))
    rows = list(q(f"SELECT {_COLS} WHERE m.entity_id IN ({inn}) AND s.last_updated_ts >= :t0 "
                  f"AND s.last_updated_ts < :t1 ORDER BY s.last_updated_ts", {**p, "t0": t0, "t1": t1}))
    base = []
    for e in ids:  # value before the window: changes are measured against it, it is not a row itself
        base += list(q(f"SELECT {_COLS} WHERE m.entity_id = :e AND s.last_updated_ts < :t0 AND s.state "
                       f"NOT IN ('unavailable', 'unknown', '') ORDER BY s.last_updated_ts DESC LIMIT 1",
                       {"e": e, "t0": t0}))
    return {"rows": rows, "base": base, "events": _events(q, rows, t0, t1)}


_EV = """SELECT e.context_id_bin, e.context_user_id_bin, e.context_parent_id_bin, e.time_fired_ts,
  t.event_type, d.shared_data
FROM events e CROSS JOIN event_types t ON e.event_type_id = t.event_type_id
LEFT JOIN event_data d ON e.data_id = d.data_id"""
_TYPES = ("call_service", "script_started", "automation_triggered")


def _events(q, rows: list, t0: float, t1: float) -> list:
    """Only the events build() can use: service calls shortly before a change (device pushes take their context) and
    everything sharing a context with a change or with one of those calls. Loading every call of the window took seconds."""
    spans: list[list[float]] = []
    for r in rows:  # rows are ordered by time
        ts = r[3]
        if spans and ts - _LOOKBACK <= spans[-1][1]:
            spans[-1][1] = ts
        else:
            spans.append([ts - _LOOKBACK, ts])
    found: dict = {}

    def add(sql: str, p: dict) -> None:
        for ev in q(sql, p):
            if ev[4] in _TYPES and t0 - _LOOKBACK <= ev[3] < t1:
                found[(ev[0], ev[3], ev[4], ev[5])] = ev

    for lo, hi in spans:
        add(f"{_EV} WHERE e.time_fired_ts >= :a AND e.time_fired_ts <= :b", {"a": lo, "b": hi})
    ctx = list({r[4] for r in rows if r[4]} | {ev[0] for ev in found.values() if ev[0]})
    for i in range(0, len(ctx), 500):
        part = {f"c{n}": c for n, c in enumerate(ctx[i:i + 500])}
        add(f"{_EV} WHERE e.context_id_bin IN ({', '.join(':' + k for k in part)})", part)
    return sorted(found.values(), key=lambda ev: ev[3])


# ------------------------------------------------------------------ pure timeline build ---------------
def _num(v: Any) -> float | None:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def _parse(state: str, attrs: str | None, spec: dict[str, str]) -> dict | None:
    if state in _BAD:
        return None
    a = None
    out = {}
    for field, how in spec.items():
        if how == "state":
            out[field] = state
        elif how == "power":
            out[field] = state not in _OFF
        elif how.startswith("attr:"):
            if a is None:
                try:
                    a = json.loads(attrs or "{}")
                except ValueError:
                    a = {}
            out[field] = next((v for v in (_num(a.get(k)) for k in how[5:].split(",")) if v is not None), None)
    return out


def build(raw: dict, sources: dict[str, dict[str, str]], names: dict[str, str],
          automations: dict[str, str], runs: dict[str, float] | None = None,
          sources_of: dict[str, str] | None = None) -> list[dict]:
    """names: user_id hex -> display name; automations: context ULID -> automation name; runs: -> trigger time;
    sources_of: -> what triggered that run."""
    ctx_ev: dict[str, set] = {}
    ctx_auto: dict[str, str] = {}
    near = []  # (ts, ctx, user, parent) of service calls that name one of the entities
    for cid, uid, pid, ts, typ, data in raw["events"]:
        c = _ulid(cid)
        ctx_ev.setdefault(c, set()).add(typ)
        if typ == "automation_triggered":
            try:
                d = json.loads(data or "{}")
                ctx_auto[c] = d.get("name") or d.get("entity_id") or "Automation"
            except ValueError:
                pass
        elif typ == "call_service" and data and any(e in data for e in sources):
            near.append((ts, c, uid, pid))

    def who(c, uid, pid):
        # a system account (Supervisor: API calls of scripts and tools) is not a person -> automation
        if uid and names.get(uid.hex(), "Unknown user") is not None:
            return names.get(uid.hex(), "Unknown user"), "user"
        if c in automations:
            return automations[c], "automation"
        if c in ctx_auto:
            return ctx_auto[c], "automation"
        if uid or pid or ctx_ev.get(c):
            return "Automation", "automation"
        return None

    cur: dict[str, Any] = {f: None for spec in sources.values() for f in spec}
    for eid, state, attrs, *_ in raw["base"]:
        p = _parse(state, attrs, sources.get(eid, {}))
        p and cur.update(p)
    cands = [(ts, _ulid(c), u, pp) for _, _, _, ts, c, u, pp in raw["rows"]] + near
    cands.sort(key=lambda x: x[0])
    out: list[dict] = []
    last: set = set()  # fields the last row changed
    for eid, state, attrs, ts, cid, uid, pid in raw["rows"]:
        p = _parse(state, attrs, sources.get(eid, {}))
        if not p:
            continue
        changed = [k for k, v in p.items() if cur.get(k) is not None and cur[k] != v]
        cur.update(p)
        if not changed:
            continue
        w = who(_ulid(cid), uid, pid)
        by_ctx = _ulid(cid)
        cause = None  # when the command behind a late device push was given
        if w is None:  # a device push: the closest earlier resolvable context of the same entities
            for cts, c, u, pp in reversed(cands):
                if cts > ts:
                    continue
                if cts < ts - _LOOKBACK:
                    break
                w = who(c, u, pp)
                if w:
                    cause = cts
                    by_ctx = c
                    break
        w = w or ("Unknown", "unknown")
        row = {"t": round(ts, 3), "who": w[0], "by": w[1], **cur}
        if cause is not None:
            row["cause"] = round(cause, 3)
        if w[1] == "automation" and by_ctx in (runs or {}):
            row["run"] = round(runs[by_ctx], 3)
            if (sources_of or {}).get(by_ctx):
                row["src"] = sources_of[by_ctx]
        # mode then temperature from one action = one row; the same field twice (on, then off) stays two rows
        if out and out[-1]["who"] == row["who"] and ts - out[-1]["t"] <= _MERGE and not set(changed) & last:
            row["t"] = out[-1]["t"]
            out[-1] = row
            last |= set(changed)
        else:
            out.append(row)
            last = set(changed)
    return out


def trigger_match(config: dict, ids: set[str], devices: set[str], platforms: set[str]) -> dict | None:
    """{"event": has a bus event trigger of these entities' integration} if one of them triggers the automation."""
    found, event = False, False

    def mentions(v: Any) -> bool:
        if isinstance(v, dict):
            return any(mentions(x) for x in v.values())
        if isinstance(v, (list, tuple, set)):
            return any(mentions(x) for x in v)
        return isinstance(v, str) and (v in devices or not ids.isdisjoint(re.findall(r"\w+\.\w+", v)))

    def walk(node: Any) -> None:
        nonlocal found, event
        if isinstance(node, (list, tuple)):
            for x in node:
                walk(x)
        elif isinstance(node, dict) and node.get("enabled") is not False:
            if "triggers" in node:
                walk(node["triggers"])
                return
            if mentions(node):
                found = True
            types = node.get("event_type") or []
            types = [types] if isinstance(types, str) else types
            other = (node.get("event_data") or {}).get("device_id")  # an event of another device
            if any(str(t).startswith(f"{p}_") for t in types for p in platforms) and (not other or other in devices):
                found = event = True

    walk(config.get("triggers") or config.get("trigger") or [])
    return {"event": event} if found else None


def trigger_runs(ctx: dict[str, list], autos: dict[str, dict], ids: set[str], platforms: set[str],
                 t0: float, t1: float) -> list[dict]:
    """Remembered runs of autos ({entity_id: {"name", "event"}}) that one of the entities triggered, oldest first."""
    by_name = {a["name"]: e for e, a in autos.items()}
    out = []
    for v in ctx.values():
        name, t = v[0], v[1]
        if not t0 <= t < t1:
            continue
        eid, source, cause = v[2:5] if len(v) >= 5 else (by_name.get(name), None, None)
        if eid not in autos:
            continue
        entity, event = None, None if autos[eid]["event"] else False
        if source:
            entity = next((e for e in re.findall(r"\w+\.\w+", source) if e in ids), None)
            event = source.startswith("event") and any(f"'{p}_" in source for p in platforms)
            if not entity and not event and (source.startswith(("event", "time")) or re.search(r"\w+\.\w+", source)):
                continue  # this run was started by something else
        out.append({"t": round(t, 3), "cause": round(cause or t, 3), "entity": entity, "event": event,
                    "entity_id": eid, "name": name})
    return sorted(out, key=lambda r: r["t"])


# ------------------------------------------------------------------ Home Assistant side ---------------
def _short(name: str) -> str:
    """'HEATING - Temporary mode ends' -> 'Temporary mode ends' (the list row is narrow)."""
    head, sep, tail = name.partition(" - ")
    return tail.strip() if sep and head.isupper() and tail.strip() else name


def _automation_name(hass: HomeAssistant, entity_id: str | None) -> str:
    st = hass.states.get(entity_id) if entity_id else None
    return _short(str(st.attributes.get("friendly_name") or entity_id) if st else (entity_id or "Automation"))


def _trace_contexts(hass: HomeAssistant) -> dict[str, str]:
    """Context id -> automation entity_id from HA's stored automation traces (internal data, best effort)."""
    out: dict[str, str] = {}
    try:
        reg = er.async_get(hass)
        for key, runs in (hass.data.get("trace") or {}).items():
            domain, _, item_id = str(key).partition(".")
            if domain != "automation":
                continue
            eid = reg.async_get_entity_id("automation", "automation", item_id)
            for tr in list(runs.values()):
                c = getattr(tr, "context", None)
                if c is not None and getattr(c, "id", None):
                    out[c.id] = eid
    except Exception:  # noqa: BLE001
        _LOGGER.debug("automation traces unavailable", exc_info=True)
    return out


async def _names(hass: HomeAssistant, raw: dict) -> dict[str, str]:
    uids = {u.hex() for part in ("rows", "events") for r in raw[part]
            for u in [r[5] if part == "rows" else r[1]] if u}
    persons = {s.attributes.get("user_id"): s.attributes.get("friendly_name") or s.entity_id
               for s in hass.states.async_all("person")}
    out = {}
    for u in uids:
        if persons.get(u):
            out[u] = persons[u]
            continue
        user = await hass.auth.async_get_user(u)
        out[u] = None if user and user.system_generated else (user.name if user and user.name else "Unknown user")
    return out


@websocket_api.websocket_command({
    vol.Required("type"): "aether_opaline/timeline",
    vol.Required("start_time"): vol.Coerce(float),
    vol.Required("end_time"): vol.Coerce(float),
    vol.Required("sources"): vol.All(
        {str: {str: vol.Any("state", "power", vol.Match(r"^attr:[\w,]+$"))}}, vol.Length(min=1, max=32)),
    # True: every entity gets its own rows ({"by_entity": {entity_id: rows}}) instead of one combined list
    vol.Optional("separate", default=False): bool,
})
@websocket_api.async_response
async def _ws_timeline(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    from homeassistant.components.recorder import get_instance
    from homeassistant.helpers.recorder import session_scope
    from sqlalchemy import text

    t0, t1 = msg["start_time"], msg["end_time"]
    if not 0 < t1 - t0 <= 32 * 86400:
        connection.send_error(msg["id"], "invalid_range", "end_time must be after start_time, at most 32 days")
        return
    ids = list(msg["sources"])
    groups = [[e] for e in ids] if msg["separate"] else [ids]

    def recorded(a: float, b: float) -> list[dict]:
        with session_scope(hass=hass, read_only=True) as session:
            return [fetch(lambda sql, p: session.execute(text(sql), p).fetchall(), g, a, b) for g in groups]

    def archived(a: float, b: float, day) -> tuple[list[dict], dict]:
        con = days.open_day(hass.config.path(), day)
        if con is None:
            return [], {}
        try:
            return [fetch(days.query(con), g, a, b) for g in groups], days.contexts(con)
        finally:
            con.close()

    ctx = dict(hass.data.get(_DATA, {}).get("ctx", {}))
    parts = []
    try:
        for a, b, day in days.split(t0, t1):
            if day is None:
                parts.append(await get_instance(hass).async_add_executor_job(recorded, a, b))
                continue
            raws, old = await hass.async_add_executor_job(archived, a, b, day)
            ctx.update(old)
            if raws:
                parts.append(raws)
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning("timeline query failed: %s", err)
        connection.send_error(msg["id"], "query_failed", str(err))
        return
    autos = {c: _automation_name(hass, e) for c, e in _trace_contexts(hass).items()}
    autos.update({c: v[0] for c, v in ctx.items()})
    runs = {c: v[1] for c, v in ctx.items()}
    srcs = {c: v[3] for c, v in ctx.items() if len(v) > 3}
    built: list[list[dict]] = [[] for _ in groups]
    for raws in parts:  # each part starts from its own state before it, so the rows just follow each other
        for rows, g, raw in zip(built, groups, raws):
            rows += build(raw, {e: msg["sources"][e] for e in g}, await _names(hass, raw), autos, runs, srcs)
    connection.send_result(msg["id"], {"by_entity": dict(zip(ids, built))} if msg["separate"] else {"rows": built[0]})


@websocket_api.websocket_command({
    vol.Required("type"): "aether_opaline/trigger_runs",
    vol.Required("entity_ids"): vol.All([str], vol.Length(min=1, max=32)),
    vol.Required("start_time"): vol.Coerce(float),
    vol.Required("end_time"): vol.Coerce(float),
})
@websocket_api.async_response
async def _ws_trigger_runs(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    reg = er.async_get(hass)
    if not msg["end_time"] - msg["start_time"] <= 32 * 86400:
        connection.send_error(msg["id"], "invalid_range", "at most 32 days")
        return
    ids, devices, platforms = set(msg["entity_ids"]), set(), set()
    for e in msg["entity_ids"]:
        if entry := reg.async_get(e):
            platforms.add(entry.platform)
            if entry.device_id:
                devices.add(entry.device_id)
    for d in devices:  # the device's event entities (unlock, door opened) are the same happenings
        ids |= {x.entity_id for x in er.async_entries_for_device(reg, d) if x.domain == "event"}
    autos = {}
    for ent in getattr(hass.data.get("automation"), "entities", ()):
        hit = trigger_match(getattr(ent, "raw_config", None) or {}, ids, devices, platforms)
        if hit:
            autos[ent.entity_id] = {"name": _automation_name(hass, ent.entity_id), **hit}
    def archived(day) -> dict:
        con = days.open_day(hass.config.path(), day)
        if con is None:
            return {}
        try:
            return days.contexts(con)
        finally:
            con.close()

    ctx = dict(hass.data.get(_DATA, {}).get("ctx", {}))
    for _, _, day in days.split(msg["start_time"], msg["end_time"]):
        if day is not None:
            ctx.update(await hass.async_add_executor_job(archived, day))
    connection.send_result(msg["id"], {"automations": sorted(autos), "runs": trigger_runs(
        ctx, autos, ids, platforms, msg["start_time"], msg["end_time"])})


async def async_setup_timeline(hass: HomeAssistant) -> None:
    """Register the websocket command and remember automation run contexts (once per HA run)."""
    if _DATA in hass.data:
        return
    store: Store = Store(hass, 1, f"{DOMAIN}.automation_contexts")
    ctx: dict[str, list] = ((await store.async_load()) or {}).get("ctx", {})
    hass.data[_DATA] = {"ctx": ctx}

    def data() -> dict:
        cut = time.time() - _KEEP
        for k in [k for k, v in ctx.items() if v[1] < cut]:
            del ctx[k]
        return {"ctx": ctx}

    @callback
    def on_automation(ev: Event) -> None:
        # the automation's actions run with this event's context, so states it changes carry the same id
        # source ("state of sensor.x", "event 'type'") says what started it; a state trigger with "for" started
        # when that entity changed, not now
        source, now = str(ev.data.get("source") or ""), time.time()
        st = next((s for e in re.findall(r"\w+\.\w+", source) if (s := hass.states.get(e))), None)
        ctx[ev.context.id] = [_short(str(ev.data.get("name") or ev.data.get("entity_id") or "Automation")),
                              now, ev.data.get("entity_id"), source, st.last_changed.timestamp() if st else now]
        store.async_delay_save(data, 60)

    hass.bus.async_listen("automation_triggered", on_automation)
    websocket_api.async_register_command(hass, _ws_timeline)
    websocket_api.async_register_command(hass, _ws_trigger_runs)
