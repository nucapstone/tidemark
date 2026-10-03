#!/usr/bin/env python3
# MISE description = "Delete the Actions cache entries newer workflow runs replaced"
"""
Deletes the Actions cache entries that newer workflow runs have replaced,
as the `gha:prune` task that the `🧹 Prune` job of the `🌊 Warm` workflow
runs with the runner's own interpreter and the `gh` installed on it. The
task reads every entry into `Caches` as an `Entry`, groups the entries by
`Generation`, the cache each one's `Key` names beside the branch or pull
request that saved it, and keeps the newest of each. It deletes the older
ones through `gh cache delete` under the prune job's `actions: write`
permission, and prints a line for each deleted entry and then the total
number of bytes freed.
"""

from dataclasses import dataclass, fields
from itertools   import groupby
from json        import loads
from operator    import attrgetter
from re          import fullmatch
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
    def generation(self) -> Generation | None:
        """
        Works out which generation the entry belongs to, where every version
        of the same cache shares one generation, so the archive a later run
        saves for a new mise release replaces the one saved for the old.

        Returns:
            The generation of the cache the entry's key names, saved by the
            branch or pull request its `ref` names, or `None` for a key
            carrying no hash, which belongs to no generation.
        """
        key = Key.read(self.key)
        return Generation(cache=key.cache, ref=self.ref) if key.hashed else None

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


@dataclass(frozen=True, kw_only=True, order=True)
class Generation:
    """
    The cache a key names and the branch or pull request that saved it,
    which every version of that cache shares, compared field by field in the
    order declared.
    """

    cache : str
    ref   : str


@dataclass(frozen=True, kw_only=True)
class Key:
    """
    One cache key, read as the parts `-` separates. A workflow run that
    saves a cache ends its key in a hash of the files that decide its
    contents, and the key of a mise archive also names the mise release it
    holds, as in `mise-v1-linux-x64-ubuntu26-2026.10.0-<hash>`.
    """

    cache   : str
    digest  : str | None
    release : str | None

    @property
    def hashed(self) -> bool:
        """
        Tells whether the key carries a hash after a `-`.
        """
        return self.digest is not None

    @classmethod
    def read(cls, key: str) -> Self:
        """
        Splits `key` on `-`, taking the last part as the hash wherever
        another part comes before it, the first part after the opening one
        that is three numbers joined by `.` as the release, and every part
        before the hash other than the release as the cache.
        """
        *named, last = key.split("-")
        release      = next(
            (part for part in named[1:] if fullmatch(r"\d+\.\d+\.\d+", part)),
            None
        )
        return cls(
            cache   = "-".join(part for part in named if part != release),
            digest  = last if named else None,
            release = release
        )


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
        entry of the same generation replaces, leaving out an entry that
        belongs to no generation.

        Returns:
            The replaced entries, grouped by generation and ordered oldest
            first within each group.
        """
        ordered = sorted(
            (entry for entry in self.entries if entry.generation),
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
