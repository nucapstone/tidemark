"""
Turns the verdict a hook module returns into the JSON reply Claude Code
reads, looking each advisory up in `advice.toml` and dropping any advisory
the same session and agent already received.

The ledger of received advisories lives under `HOOKS_STATE_DIR`, which the
mise config points at `.cache/ledger`.
"""

from dataclasses import dataclass
from importlib   import resources
from os          import environ
from pathlib     import Path
from shutil      import rmtree
from tomllib     import loads

ADVICE = loads(resources.read_text("hooks", "advice.toml"))


@dataclass(frozen=True)
class Verdict:
    """
    What one hook decided about one payload, as keys into `advice.toml`.

    Attributes:
        advice : The `[context]` keys whose text the call adds, in display
                 order.
        deny   : The `[deny]` key whose text blocks the call, when it is
                 blocked.
    """

    advice : tuple[str, ...] = ()
    deny   : str | None      = None


def forget(payload: dict):
    """
    Clears the ledger of the payload's agent, so every advisory shows again
    the next time it applies.
    """
    if (directory := ledger(payload)) is not None:
        rmtree(directory, ignore_errors=True)


def ledger(payload: dict) -> Path | None:
    """
    Returns the directory recording which advisories the payload's agent has
    received this session, or `None` when `HOOKS_STATE_DIR` or the session
    id is missing.
    """
    folder, session = state(), payload.get("session_id")
    if folder is None or not session:
        return None
    return folder / session / payload.get("agent_id", "main")


def state() -> Path | None:
    """
    Returns the directory `HOOKS_STATE_DIR` names, or `None` when it is
    unset.
    """
    folder = environ.get("HOOKS_STATE_DIR")
    return Path(folder) if folder else None


def unseen(keys: tuple[str, ...], payload: dict) -> list[str]:
    """
    Returns the keys the payload's agent has not received this session and
    records each as received, keeping every key when no ledger applies.
    """
    if (directory := ledger(payload)) is None:
        return list(keys)
    directory.mkdir(exist_ok=True, parents=True)
    fresh = []
    for key in keys:
        try:
            (directory / key).touch(exist_ok=False)
        except FileExistsError:
            continue
        fresh.append(key)
    return fresh


def render(payload: dict, verdict: Verdict) -> dict | None:
    """
    Returns the reply for `verdict`, meaning a denial carrying its reason or
    the unseen advisories joined into one context, or `None` when nothing is
    left to add.
    """
    event = payload["hook_event_name"]
    if verdict.deny:
        return {
            "hookSpecificOutput": {
                "hookEventName"            : event,
                "permissionDecision"       : "deny",
                "permissionDecisionReason" : ADVICE["deny"][verdict.deny]
            }
        }
    if fresh := unseen(verdict.advice, payload):
        return {
            "hookSpecificOutput": {
                "additionalContext" : " ".join(ADVICE["context"][key] for key in fresh),
                "hookEventName"     : event
            }
        }
    return None
