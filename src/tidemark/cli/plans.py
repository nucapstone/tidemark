"""
Holds `Planned`, one file of one level `tidemark fetch swot` has listed,
beside the passes it lacks and what fetching them takes, which the command
reads to ask before a large fetch and to fetch each file in turn.
"""

from collections.abc    import Callable, Sized
from concurrent.futures import Executor
from dataclasses        import dataclass
from datetime           import timedelta

from tidemark.identity.terminal import Failure, Notice, Screen, Unit, documented
from tidemark.pipeline.config   import Level
from tidemark.storage.store     import Replacements
from tidemark.swot.aviso        import AvisoPass
from tidemark.swot.schemas      import Granule, Parts, Subset, Tally


@dataclass(frozen=True, kw_only=True)
class Planned:
    """
    One file of one level a fetch has listed, holding the passes it lacks
    and what fetching them takes, which `fetched` reads to fetch them.
    """

    absent: list[Granule] | list[AvisoPass]
    """
    The listed passes the file's directory holds no part of yet.
    """

    level: Level
    """
    The level the file belongs to, which a fetch names to request it again.
    """

    listing: Sized
    """
    Every pass the search or the catalog listed.
    """

    login: Callable[[], None] | None
    """
    The login a request of the file needs, which `fetched` runs once before
    the first, or `None` where the record's own session carries it.
    """

    subset: Parts
    """
    The manifest of the file's fetch.
    """

    threads: int | None
    """
    The most requests in flight at once, or `None` for one for each pass.
    """

    @property
    def gigabytes(self) -> float:
        """
        Estimates the gigabytes fetching the missing parts downloads, at the
        size per request `pace` gives.
        """
        return len(self.absent) * self.subset.pace[0] / 1000

    @property
    def notice(self) -> Notice:
        """
        Names the passes the file lacks and what fetching them takes, as the
        notice `declined` prints before it asks.
        """
        duration = timedelta(seconds=round(self.seconds))

        return Notice(
            item   = self.subset.kind,
            reason = (
                f"{Unit.PASS.amount(len(self.absent))} to fetch, about "
                f"{self.gigabytes:.1f} GB, at least {duration} at {self.width:,} "
                "requests at once"
            )
        )

    @property
    def seconds(self) -> float:
        """
        Estimates the fewest seconds the missing parts take to fetch, at the
        time per part `pace` gives, with every request in flight taking as
        long as one alone does, so a connection too slow to carry them all
        at that pace takes longer.
        """
        return len(self.absent) * self.subset.pace[1] / self.width

    @property
    def width(self) -> int:
        """
        Counts the requests in flight at once, `threads` or one for each
        missing pass where `threads` is `None`, and never more than the
        passes missing nor fewer than one.
        """
        return min(self.threads or len(self.absent), len(self.absent)) or 1

    def fetched(self, cores: Executor, shown: Screen) -> Failure | None:
        """
        Fetches every pass the file lacks into its directory under a bar
        on `shown`, settling each Level 2 part on the worker processes
        `cores` holds, where `Parts.prepare` first empties a directory whose
        manifest records another fetch. It records each pass that landed in
        place of a part its source revised, as `Parts.revised` reads them
        before the fetch, among the directory's `Replacements`, then writes
        the file's samples table from every part the directory holds on
        those processes and closes on the file's ledger.

        Returns:
            The failure naming how many passes failed to fetch, or `None`
            where every pass fetched.
        """
        subset = self.subset

        if self.absent and self.login is not None:
            self.login()

        subset.prepare()
        holding = subset.holding
        revised = subset.revised(self.absent)

        failed = [
            found
            for found, error in shown.track(
                subset.fetched(cores, self.absent, self.threads)
                if isinstance(subset, Subset)
                else subset.fetched(self.absent, self.threads),
                total = len(self.absent),
                unit  = Unit.PASS,
                word  = "Fetching"
            )
            if error is not None
        ]
        landed   = [found for found in self.absent if found not in failed]
        replaced = [revised[found.name] for found in landed if found.name in revised]

        Replacements.record(subset.directory, replaced)
        subset.prune(self.listing)

        if not subset.passes:
            return self.unfetched(len(self.absent))

        with shown.waiting("Writing"):
            tally = Tally.counted(
                absent  = self.absent,
                failed  = failed,
                fetched = [
                    found
                    for found in landed
                    if (found.cycle_number, found.pass_number) not in holding
                ],
                listing  = self.listing,
                replaced = replaced,
                samples  = subset.write(cores),
                subset   = subset
            )

        shown.closed(sheet=tally.ledger, where=subset.directory, word="Fetched")

        return self.unfetched(tally.failed) if tally.failed else None

    def unfetched(self, passes: int) -> Failure:
        """
        Writes the failure the fetch closes on where `passes` of the file's
        passes failed to fetch, which a fetch of the file's level requests
        again.
        """
        return Failure(
            item    = self.subset.kind,
            link    = documented("reproduce/commands#tidemark-fetch-swot"),
            problem = f"{Unit.PASS.amount(passes)} failed to fetch",
            remedy  = f"mise run data:fetch:swot {self.level}"
        )
