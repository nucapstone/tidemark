#!/usr/bin/env python3
# MISE description = "Delete the Actions cache entries newer runs have replaced"
"""
Deletes the Actions cache entries that newer runs have replaced, as the
`gha:prune` task that the `🧹 Prune` job of the `🌊 Warm` workflow runs with
the runner's own interpreter and the `gh` installed on it.

Each run that saves a cache writes an entry whose key ends in a hash of the
files that decide its contents. Two entries are versions of the same cache
when the same branch or pull request saved them and their keys differ only
in that hash. The task keeps the newest version of each cache and deletes
the older ones through `gh cache delete`, which needs the `actions: write`
permission that the prune job declares. It prints a line for each deleted
entry and the total number of bytes freed.
"""

from itertools  import groupby
from json       import loads as from_json
from subprocess import CompletedProcess, run
from typing     import TypedDict


class Entry(TypedDict):
    """
    Holds the fields that `gh cache list --json` returns for one Actions
    cache entry.
    """

    createdAt   : str
    id          : int
    key         : str
    ref         : str
    sizeInBytes : int


def gh(*arguments: str) -> CompletedProcess[str]:
    """
    Runs `gh` with `arguments`, capturing both output streams as text, and
    returns the finished process.
    """
    return run(["gh", *arguments], capture_output=True, text=True)


def delete(entry: Entry) -> bool:
    """
    Deletes one cache entry through `gh cache delete`.

    It prints the entry's key and size when GitHub accepts the request, and
    prints a warning with the error `gh` reported when GitHub refuses it.

    Returns:
        Whether GitHub accepted the request.
    """
    deletion = gh("cache", "delete", str(entry["id"]))
    if deletion.returncode:
        print(f"::warning::{entry['key']} not deleted, {deletion.stderr.strip()}")
        return False

    print(f"{entry['key']} deleted, {entry['sizeInBytes']} bytes")
    return True


def generation(entry: Entry) -> tuple[str, str]:
    """
    Works out which generation `entry` belongs to, where every version of
    the same cache shares one generation.

    Returns:
        The entry's `ref`, which names the branch or pull request that
        saved it, paired with the part of its key before the last `-`,
        which leaves out the hash at the end.
    """
    return entry["ref"], entry["key"].rpartition("-")[0]


def replaced(entries: list[Entry]) -> list[Entry]:
    """
    Groups the entries by generation and sets aside every one a newer entry
    of the same generation replaces.

    An entry whose key holds no `-` has no hash to remove and belongs to no
    generation, so it is never returned.

    Returns:
        The replaced entries, grouped by generation and ordered oldest first
        within each group.
    """
    ordered = sorted(
        (entry for entry in entries if "-" in entry["key"]),
        key = lambda entry: (generation(entry), entry["createdAt"])
    )

    return [
        entry
        for _, group in groupby(ordered, key=generation)
        for entry in list(group)[:-1]
    ]


if __name__ == "__main__":

    # `gh cache list` returns at most 30 entries unless `--limit` sets a higher number.
    listing = gh(
        "cache",
        "list",
        "--json",
        "createdAt,id,key,ref,sizeInBytes",
        "--limit",
        "100"
    )
    if listing.returncode:
        print(f"::error::gh cache list failed, {listing.stderr.strip()}")
        raise SystemExit(1)

    stale   = replaced(from_json(listing.stdout))
    removed = [entry for entry in stale if delete(entry)]

    print(
        f"{len(removed)} of {len(stale)} replaced entries deleted, "
        f"{sum(entry['sizeInBytes'] for entry in removed)} bytes freed"
    )
