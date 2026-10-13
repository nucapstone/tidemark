"""
Rebuilds the station catalog, or reports how far the live answer has drifted
from the table the package ships. The `data:catalog` task runs this command.
"""

from tidemark.gauges.catalog import Catalog


def catalog(*, check: bool = False) -> int | str:
    """
    Rebuilds the station catalog from the NERACOOS ERDDAP, the NOAA CO-OPS
    metadata API, and the Hohonu dashboard.

    A rebuild prints every notice it gathered, above a line naming how many
    stations it wrote. A notice names something the rebuild could not read
    from the services, such as a gauge's sensor type, or names a gauge it
    left out of the table because its dataset id opens on a prefix no vendor
    is declared under.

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
    shipped = Catalog.shipped()
    live    = Catalog.assembled(shipped)

    if not check:
        live.write()
        return "\n".join([*live.notices, f"Wrote {len(live.stations)} stations"])

    differences = shipped.drift(live)
    print("\n".join([*live.notices, *differences]))

    return 1 if differences else 0
