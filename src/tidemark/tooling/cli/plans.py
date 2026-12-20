"""
Holds `Planned`, one file of one level `tidemark fetch swot` has listed,
beside the passes it lacks and what fetching them takes, which the command
reads to ask before a large fetch and to fetch every file at once.
"""

from collections.abc    import Callable, Collection, Iterator, Mapping, Sequence
from concurrent.futures import Executor, FIRST_COMPLETED, wait
from contextlib         import ExitStack
from dataclasses        import dataclass, replace
from datetime           import timedelta
from more_itertools     import map_reduce
from operator           import itemgetter

from tidemark.analysis.pipeline.config import Level
from tidemark.site.identity.terminal   import Failure, Notice, Screen, Unit, documented
from tidemark.sources.storage.atomic   import refreshing
from tidemark.sources.storage.store    import Replacement, Replacements, Source, Store
from tidemark.sources.swot.aviso       import AvisoPass, AvisoSubset
from tidemark.sources.swot.samples     import Samples
from tidemark.sources.swot.schemas     import Granule, Listing, Named, Parts, PassRevision, Tally


class Incomplete(Exception):
    """
    Discard a partial refresh when there is an existing snapshot.
    """


@dataclass(eq=False, frozen=True, kw_only=True)
class Planned:
    """
    One file of one level a fetch has listed, holding the passes it lacks
    and what fetching them takes, which `fetched` reads to fetch every
    file's at once, each plan equal only to itself.
    """

    absent: list[Granule] | list[AvisoPass]
    """
    The listed passes the file's directory holds no part of yet.
    """

    listing: Listing | Sequence[Named]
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

    before: frozenset[PassRevision] = frozenset()
    """
    Revisions present before listing began, which the source may have retired.
    """

    refresh: bool = False
    """
    Whether the caller requested fresh copies of matching passes.
    """

    @property
    def gigabytes(self) -> float:
        """
        Estimates the gigabytes fetching the missing parts downloads, at the
        size per request `pace` gives.
        """
        return len(self.absent) * self.subset.pace[0] / 1000

    @property
    def level(self) -> Level:
        """
        Names the level the file belongs to, which a fetch names to request
        it again, as `Parts.level` declares it for the file's fetch.
        """
        return self.subset.level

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

    @classmethod
    def build(
        cls,
        cores   : Executor,
        planned : Sequence[Planned],
        shown   : Screen,
        table   : Samples
    ) -> list[Tally | None]:
        """
        Collect parts, revisions and derived tables within a single staged
        tree.
        """
        held = {plan: plan.readied() for plan in planned}

        failed = map_reduce(
            (
                (plan, found)
                for plan, found, error in shown.track(
                    cls.landed(cores, planned),
                    total = sum(len(plan.absent) for plan in planned),
                    unit  = Unit.PASS,
                    word  = "Fetching"
                )
                if error is not None
            ),
            itemgetter(0),
            itemgetter(1)
        )

        return [
            plan.tallied(
                cores,
                failed.get(plan, []),
                *held[plan],
                shown = shown,
                table = table
            )
            for plan in planned
        ]

    @classmethod
    def fetched(
        cls,
        cores   : Executor,
        planned : Sequence[Planned],
        shown   : Screen,
        table   : Samples
    ) -> list[Failure]:
        """
        Fetches every pass each of `planned` lacks at once, as `landed`
        fetches them, under one bar on `shown`, once each plan is `readied`,
        then records what each file replaced and brings the samples `table`
        up to date for each file in turn, as `tallied` sets out.

        Returns:
            The failure of each file naming how many of its passes failed to
            fetch.
        """
        if not planned:
            return []
        live = Store().directory(Source.SWOT)
        try:
            with refreshing(live) as staged:
                def candidate(parts: Parts) -> Parts:
                    """
                    Route worker reads and writes to this invocation's
                    private tree.
                    """
                    copy       = parts.model_copy()
                    copy._root = staged
                    return copy

                plans = []
                for plan in planned:
                    subset   = candidate(plan.subset)
                    absent   = subset.absent(plan.listing, refresh=plan.refresh)
                    approved = {found.name for found in plan.absent}
                    if any(found.name not in approved for found in absent):
                        failures = [plan.unfetched()]
                        raise Incomplete
                    plans.append(replace(plan, absent=absent, subset=subset))
                working = table.model_copy(
                    update = {
                        name: candidate(getattr(table, name)) for name in (
                            "expert", "unsmoothed", "level3"
                        )
                    }
                )
                tallies  = cls.build(cores, plans, shown, working)
                failures = [
                    plan.unfetched(tally.failed if tally else len(plan.absent))
                    for plan, tally in zip(planned, tallies, strict=True)
                    if tally is None or tally.failed
                ]
                if failures and any(plan.subset.directory.exists() for plan in planned):
                    raise Incomplete
        except Incomplete:
            return failures

        for plan, tally in zip(planned, tallies, strict=True):
            if tally:
                shown.closed(
                    sheet = tally.ledger,
                    where = plan.subset.directory,
                    word  = "Fetched"
                )
        return failures

    @staticmethod
    def landed(
        cores   : Executor,
        planned : Sequence[Planned]
    ) -> Iterator[tuple[Planned, Named, BaseException | None]]:
        """
        Fetches every pass each of `planned` lacks at once, each file's
        requested as `Parts.requesting` requests them, as wide as `width`,
        settles each pass on `cores` through `Parts.settled` as it lands,
        and moves each part into place through `Parts.keep`.

        Parts are settled on processes, each holding a `Parts.lock` of its
        own, so cuts in different processes run together, and each importing
        `netCDF4` on the one thread it writes on, the one thread netCDF-C
        writes a file cleanly on. Stopping partway cancels every pass not
        yet started.

        Yields:
            Each plan beside one of its passes, once its part sits in the
            file's directory beside `None`, or once its request or its part
            fails beside the error that stopped it.
        """
        with ExitStack() as stack:
            landing = {
                future: (plan, found)
                for plan in planned
                for future, found in stack.enter_context(
                    plan.subset.requesting(plan.absent, plan.width)
                ).items()
            }
            settling = {}

            try:
                while landing or settling:
                    done, _ = wait([*landing, *settling], return_when=FIRST_COMPLETED)

                    for future in done:
                        if future in landing:
                            plan, found = landing.pop(future)

                            if future.exception() is None:
                                settling[cores.submit(
                                    plan.subset.settled,
                                    found,
                                    *future.result()
                                )] = plan, found
                                continue
                        else:
                            plan, found = settling.pop(future)

                            if future.exception() is None:
                                plan.subset.keep(found, future.result())

                        yield plan, found, future.exception()
            finally:
                for future in settling:
                    future.cancel()

    def readied(self) -> tuple[Collection[tuple[int, int]], dict[str, Replacement]]:
        """
        Runs the file's login once wherever a pass it lacks needs one, then
        readies its directory through `Parts.prepare`, which empties one
        whose manifest records another fetch, and reads what it holds before
        any pass lands.

        Returns:
            The cycle and the pass of each part the directory holds, as
            `Parts.holding` maps them, beside each pass it lacks whose file
            revises a part it holds, as `Parts.revised` records them.
        """
        if self.absent and self.login is not None:
            self.login()

        self.subset.prepare()

        return self.subset.holding.keys(), self.subset.revised(self.absent)

    def tallied(
        self,
        cores   : Executor,
        failed  : Collection[Named],
        holding : Collection[tuple[int, int]],
        revised : Mapping[str, Replacement],
        *,
        shown   : Screen,
        table   : Samples
    ) -> Tally | None:
        """
        Records each pass that landed in place of a part its source revised,
        as `revised` names them, among the directory's `Replacements`,
        and removes superseded and retired parts. It then updates the
        samples `table` from the remaining parts on `cores` through
        `Samples.update`.

        Returns:
            Counts to report after publication, or `None` for no passes.
        """
        subset   = self.subset
        landed   = [found for found in self.absent if found not in failed]
        replaced = [revised[found.name] for found in landed if found.name in revised]

        Replacements.record(subset.directory, replaced)
        subset.prune(self.listing, before=self.before)

        if not subset.passes:
            return None

        if (
            isinstance(subset, AvisoSubset)
            and (parts := subset.underived(table.coastline))
        ):
            with shown.waiting("Deriving"):
                subset.derive(table.coastline, cores, parts)

        with shown.waiting("Staging"):
            return Tally.counted(
                absent  = self.absent,
                failed  = failed,
                fetched = [
                    found
                    for found in landed
                    if (found.cycle_number, found.pass_number) not in holding
                ],
                folder   = table.folder(),
                listing  = self.listing,
                replaced = replaced,
                rows     = table.update(cores),
                subset   = subset
            )

    def unfetched(self, passes: int | None = None) -> Failure:
        """
        Report the failed downloads or a change that invalidated the plan
        before downloading began.
        """
        return Failure(
            item    = self.subset.kind,
            link    = documented("reproduce/commands#tidemark-fetch-swot"),
            problem = (
                "stored passes changed after listing"
                if passes is None
                else f"{Unit.PASS.amount(passes)} failed to fetch"
            ),
            remedy = f"mise run data:fetch:swot {self.level}"
        )
