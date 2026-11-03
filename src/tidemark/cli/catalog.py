"""
Rebuilds the station catalog, or reports how far the live answer has drifted
from the table the package ships. The `data:catalog` task runs this command.
"""

from functools import partial

from tidemark.cli.screen        import screen
from tidemark.gauges.catalog    import Catalog
from tidemark.identity.terminal import Guide, Unit


def catalog(*, check: bool = False) -> int:
    """
    Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS
    metadata API, the Hohonu dashboard, and the USGS Water Data API.

    A NOAA station whose datum table lists no NAVD 88 takes its NAVD 88
    offset from its CO-OPS bench mark sheet, NGS's Data Explorer, and
    NOAA's VDatum, and a USGS gauge whose gage datum no survey set takes the
    altitude USGS records for it.

    A rebuild prints a notice line for each thing it could not read or
    settle, naming the gauge, or the column the table lost, beside the
    reason, such as a sensor type left unread, or a gauge left out of the
    table because its dataset id opens on a prefix no vendor is declared
    under. It closes on the folder it wrote beside the time the command
    took, over a ledger naming the table, how many stations it holds, and
    how many each service supplied.

    Args:
        check: Reads the same services without writing the table, prints
               every station the live answer adds, drops, or changes, with
               each gauge it left out of the table among the added, and
               exits 1 where anything differs.

    Examples:
        Rebuild the table the package ships from the services that publish
        the gauge metadata:

        ```bash
        mise run data:catalog
        ```

        Read those same services without writing anything:

        ```bash
        mise run data:catalog -- --check
        ```
    """
    shown   = screen()
    shipped = Catalog.shipped()
    live    = Catalog.assembled(
        shipped,
        track = partial(shown.track, unit=Unit.STATION, word="Reading")
    )
    shown.noted(live.notices)

    if not check:
        live.write()
        shown.closed(
            guide = Guide(read="data/stations"),
            sheet = live.ledger,
            where = Catalog.destination().parent,
            word  = "Wrote"
        )
        return 0

    return shown.drifted(shipped.drift(live))
