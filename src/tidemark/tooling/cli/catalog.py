"""
Rebuilds the station catalog, recording the answers it reads, or rebuilds
it again from the answers the last rebuild recorded and reports how far
that reads from the table the package ships. The `data:catalog` task runs
this command.
"""

from functools import partial
from pathlib   import Path
from pydantic  import ValidationError
from tempfile  import TemporaryDirectory

from tidemark.site.identity.terminal      import Guide, Sheet, Unit
from tidemark.sources.gauges.catalog      import Catalog
from tidemark.sources.gauges.harmonics    import Harmonics
from tidemark.sources.gauges.responses    import Responses
from tidemark.sources.services.exceptions import Unrecorded
from tidemark.sources.storage.atomic      import publication, published
from tidemark.sources.swot.origins        import Origins
from tidemark.tooling.cli.fetch           import seeding
from tidemark.tooling.cli.screen          import screen


def catalog(*, check: bool = False) -> int:
    """
    Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS
    metadata API, and the USGS Water Data API.

    A NOAA station whose datum table lists no NAVD 88 takes its NAVD 88
    offset from its CO-OPS bench mark sheet, NGS's Data Explorer, and
    NOAA's VDatum, and a USGS gauge whose gage datum no survey set takes the
    altitude USGS records for it.

    A rebuild and a check both refuse a shipped table that fails the schema
    the package declares, printing the fault and exiting 1.

    A rebuild prints a notice line for each thing it could not read or
    settle, naming the gauge, or the column the table lost, beside the
    reason, such as a datum other than NAVD 88, or a gauge left out of the
    table because its dataset id opens on a prefix no vendor is declared
    under. It closes on a ledger naming the table, how many stations it
    holds, and how many each service supplied, beside the folder it wrote
    and the time the command took.

    A rebuild records each service's answers under `data/gauges/catalog/`
    and writes the answers it recorded to the `parts.json` holding the
    schedule's and the comparison's.

    Args:
        check: Rebuilds the table from the answers `parts.json` records
               without writing anything, seeding any it lacks from the
               newest release carrying the catalog's tar, asking no service
               and carrying each low-cost gauge's sensor type from the
               shipped table. It prints every station that rebuild adds,
               drops, or changes, with each gauge it left out of the table
               among the added, and exits 1 where anything differs or an
               answer is missing.

    Examples:
        Rebuild the table the package ships from the services that publish
        the gauge metadata:

        ```bash
        mise run data:catalog
        ```

        Rebuild it from the answers the last rebuild recorded, writing
        nothing:

        ```bash
        mise run data:catalog -- --check
        ```
    """
    shown = screen()

    before = Origins.inputs("catalog")
    try:
        shipped = Catalog.shipped()
    except ValidationError as refused:
        shown.errors.print(Catalog.refusal(refused))
        return 1

    recorded  = Origins.shipped()
    responses = Responses()

    if check and recorded.lacking("catalog"):
        seeding(responses.restored, shown)

    if recorded.stopped("catalog", shown, check=check):
        return 1

    track = partial(shown.track, unit=Unit.STATION, word="Reading")

    if check:
        try:
            with responses.replaying():
                live      = Catalog.assembled(shipped, track=track)
                harmonics = Harmonics.assembled(live.coops)
        except Unrecorded as unrecorded:
            shown.errors.print(
                Origins.restoring(
                    "catalog",
                    responses.directory,
                    f"holds no answer for {unrecorded}"
                )
            )
            return 1

        shown.noted(live.notices)
        with published():
            recorded.confirm("catalog")
            return shown.drifted(
                [*shipped.drift(live), *Harmonics.shipped().drift(harmonics)]
            )

    directory = responses.directory
    directory.parent.mkdir(exist_ok=True, parents=True)
    with TemporaryDirectory(dir=directory.parent, prefix=".catalog.") as folder:
        candidate = responses.model_copy(
            update = {"directory": Path(folder, directory.name)}
        )
        with candidate.recording():
            live      = Catalog.assembled(shipped, track=track)
            harmonics = Harmonics.assembled(live.coops)

        shown.noted(live.notices)
        kept = recorded.kept("catalog", {candidate: candidate.files})
        with published(), publication() as stage:
            candidate.directory.rename(stage(directory))
            live.write()
            harmonics.write()
            kept.commit("catalog", before)
    shown.closed(
        guide = Guide(read="data/stations"),
        sheet = Sheet.tables([*live.ledger.items, *harmonics.ledger.items]),
        where = Catalog.destination().parent,
        word  = "Wrote"
    )

    return 0
