#!/usr/bin/env python3
# MISE description = "Delete the Actions cache entries newer runs have replaced"
"""
Deletes the Actions cache entries newer runs have replaced, using the
runner's own interpreter and the `gh` it carries.

Reads the entries the repository holds, keeps the newest for each key with
the trailing content hash removed, and deletes the rest through `gh cache
delete`, which needs the `actions: write` permission the warm workflow's
gate job declares. Reports each delete and the total the run reclaimed.
"""

from itertools  import pairwise
from json       import loads as from_json
from subprocess import run


def delete(entry: dict) -> bool:
    """
    Deletes one cache entry and reports whether GitHub accepted the delete.
    """
    deletion = run(
        ["gh", "cache", "delete", str(entry["id"])],
        capture_output = True,
        text           = True
    )
    if deletion.returncode:
        print(f"::warning::{entry['key']} not deleted, {deletion.stderr.strip()}")
        return False

    print(f"{entry['key']} deleted, {entry['sizeInBytes']} bytes")
    return True


def generation(entry: dict) -> str:
    """
    Returns the entry's key without its trailing content hash, which is what
    every generation of that entry shares.
    """
    return entry["key"].rpartition("-")[0]


def superseded(entries: list[dict]) -> list[dict]:
    """
    Returns every entry that a newer entry of the same generation replaces,
    leaving out a key with no trailing segment to strip.

    Args:
        entries: The cache records `gh cache list --json` returns.

    Returns:
        The replaced entries, grouped by generation and oldest first.
    """
    ordered = sorted(
        (entry for entry in entries if generation(entry)),
        key = lambda entry: (generation(entry), entry["createdAt"])
    )

    return [
        entry
        for entry, following in pairwise(ordered)
        if generation(entry) == generation(following)
    ]


if __name__ == "__main__":

    # `gh cache list` returns 30 entries without `--limit`.
    listing = run(
        [
            "gh", "cache", "list", "--json",
            "createdAt,id,key,sizeInBytes", "--limit", "100"
        ],
        capture_output = True,
        text           = True
    )
    if listing.returncode:
        print(f"::error::gh cache list failed, {listing.stderr.strip()}")
        raise SystemExit(1)

    stale   = superseded(from_json(listing.stdout))
    removed = [entry for entry in stale if delete(entry)]

    print(
        f"{len(removed)} of {len(stale)} superseded entries deleted, "
        f"{sum(entry['sizeInBytes'] for entry in removed)} bytes reclaimed"
    )
