#!/usr/bin/env python3
# MISE description = "Delete the Actions cache entries newer workflow runs replaced"
"""
Deletes the Actions cache entries that newer workflow runs have replaced, as
the `gha:prune` task that the `🧹 Prune` job of the `🌊 Warm` workflow runs
with the runner's own interpreter and the `gh` installed on it. The task
reads every entry into `Caches` as an `Entry` and keeps the newest version
of each cache. It deletes the older ones through `gh cache delete`, which
needs the `actions: write` permission the prune job declares. It prints a
line for each deleted entry and then the total number of bytes freed.
"""

from dataclasses import dataclass, fields
from itertools   import groupby
from json        import loads
from operator    import attrgetter
from re          import sub
from subprocess  import CompletedProcess, run
from typing      import Self


def gh(*arguments: str) -> CompletedProcess[str]:
    """
    Runs `gh` with `arguments`, capturing both output streams as text, and
    returns the finished process.
    """
    return run(["gh", *arguments], capture_output=True, text=True)


@dataclass(frozen=True, kw_only=True)
class Entry:
    """
    One Actions cache entry, holding the fields `gh cache list --json`
    returns for it under the names GitHub gives them.
    """

    createdAt   : str
    id          : int
    key         : str
    ref         : str
    sizeInBytes : int

    @property
    def generation(self) -> tuple[str, str]:
        """
        Works out which generation the entry belongs to, where every version
        of the same cache shares one generation.

        Each workflow run that saves a cache writes an entry whose key
        ends in a hash of the files that decide its contents, and the
        key of a mise archive also names the mise release it holds, as
        in `mise-v1-linux-x64-ubuntu26-2026.10.0-<hash>`. Two entries are
        versions of the same cache when the same branch or pull request
        saved them and their keys differ only in that release and that hash,
        so the archive a later run saves for a new mise release replaces the
        one saved for the old.

        Returns:
            The entry's `ref`, which names the branch or pull request that
            saved it, paired with its key without the release, matched as
            three dotted numbers between two `-`, and without the part after
            the last `-`, which is the hash.
        """
        return self.ref, sub(r"-\d+\.\d+\.\d+(?=-)", "", self.key).rpartition("-")[0]

    def delete(self) -> bool:
        """
        Deletes the entry through `gh cache delete`.

        It prints the entry's key and size when GitHub accepts the request,
        and prints a warning with the error `gh` reported when GitHub
        refuses it.

        Returns:
            Whether GitHub accepted the request.
        """
        deletion = gh("cache", "delete", str(self.id))
        if deletion.returncode:
            print(f"::warning::{self.key} not deleted, {deletion.stderr.strip()}")
            return False

        print(f"{self.key} deleted, {self.sizeInBytes} bytes")
        return True


@dataclass(frozen=True)
class Caches:
    """
    The cache entries the repository holds, as `gh cache list` lists them.
    """

    entries: list[Entry]

    @property
    def replaced(self) -> list[Entry]:
        """
        Groups the entries by generation and sets aside every one a newer
        entry of the same generation replaces.

        An entry whose key holds no `-` has no hash to remove and belongs to
        no generation, so it is never returned.

        Returns:
            The replaced entries, grouped by generation and ordered oldest
            first within each group.
        """
        ordered = sorted(
            (entry for entry in self.entries if "-" in entry.key),
            key = attrgetter("generation", "createdAt")
        )

        return [
            entry
            for _, group in groupby(ordered, key=attrgetter("generation"))
            for entry in list(group)[:-1]
        ]

    @classmethod
    def listed(cls) -> Self:
        """
        Reads every entry `gh cache list` returns, requesting each field
        `Entry` declares, and stops the task where the listing fails.
        """
        # Without `--limit`, `gh cache list` returns at most 30 entries.
        listing = gh(
            "cache",
            "list",
            "--json",
            ",".join(field.name for field in fields(Entry)),
            "--limit",
            "100"
        )
        if listing.returncode:
            raise SystemExit(f"::error::gh cache list failed, {listing.stderr.strip()}")

        return cls([Entry(**row) for row in loads(listing.stdout)])

    def prune(self):
        """
        Deletes every replaced entry, then prints how many of them GitHub
        deleted and how many bytes that freed.
        """
        stale   = self.replaced
        removed = [entry for entry in stale if entry.delete()]

        print(
            f"{len(removed)} of {len(stale)} replaced entries deleted, "
            f"{sum(entry.sizeInBytes for entry in removed)} bytes freed"
        )


if __name__ == "__main__":

    Caches.listed().prune()
