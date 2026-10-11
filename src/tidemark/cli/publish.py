"""
Publishes what a fetch gathered for a teammate's clone to start from,
one noun per kind. The `data:publish:gauges` task runs `tidemark publish
gauges`.
"""

from github   import GithubException
from pathlib  import Path
from requests import RequestException
from tarfile  import TarError
from tempfile import TemporaryDirectory

from tidemark.cli.login       import cli
from tidemark.gauges.catalog  import Catalog
from tidemark.gauges.frames   import KEY
from tidemark.gauges.snapshot import DataRelease, Snapshot, Unpublished, Unseeded
from tidemark.storage.store   import Store


def gauges(*, dry_run: bool = False) -> int | str:
    """
    Packs every NOAA station's series under `data/gauges/` into a snapshot
    at `data/snapshots/gauges-YYYY-MM-DD.tar`, a plain tar of each station's
    manifest, recorded monthly means, and months with every entry's time,
    owner, and group cleared, and publishes it on the project's `data`
    release, read with `GH_TOKEN`, `GITHUB_TOKEN`, or a `gh` login.

    Before sending anything it refuses the snapshot where a station lacks
    a month the CO-OPS data inventory lists, where a station is fetched
    with another request than the newest snapshot on the release records,
    or where a month that snapshot holds is missing, printing one line for
    each and exiting 1. It then uploads the snapshot, creating the release
    as a prerelease never marked latest where the repository has none, and
    deletes every older snapshot the release holds once the upload lands.
    It also exits 1 where no login reads the repository or GitHub answers a
    request with an error.

    Args:
        dry_run: Pack and check the snapshot and print what would be sent,
                 sending nothing.

    Examples:
        Pack the NOAA stations' series and publish the snapshot:

        ```bash
        mise run data:publish:gauges
        ```

        Pack and check the snapshot without sending anything:

        ```bash
        mise run data:publish:gauges -- --dry-run
        ```
    """
    catalog  = Catalog.shipped()
    stations = catalog.series(*catalog.coops[KEY])
    snapshot = Snapshot.packed(
        Store().snapshots,
        [series for series in stations if series.ranges.held]
    )

    try:
        release = DataRelease.reached(offered=False)
        older   = release.snapshots

        with TemporaryDirectory() as scratch:
            previous = [release.download(asset, Path(scratch)) for asset in older[-1:]]
            withheld = [
                *(gap for series in stations if (gap := series.gap) is not None),
                *(line for newest in previous for line in snapshot.lost(newest))
            ]

        if withheld:
            raise Unpublished("\n".join(withheld))

        packed = (
            f"Packed {snapshot.path.name}, {snapshot.path.stat().st_size:,} bytes "
            f"holding {len(snapshot.months):,} months of {len(snapshot.requests)} "
            "stations"
        )

        if dry_run:
            replaced = ", ".join(asset.name for asset in older) or "no snapshot"

            return (
                f"{packed}, which would replace {replaced} on the {DataRelease.tag} "
                "release, and sent nothing"
            )

        deleted = release.publish(snapshot)
    except (
        GithubException, RequestException, TarError, Unpublished, Unseeded
    ) as refused:
        cli().error_console.print(str(refused))
        return 1

    return (
        f"{packed}, uploaded it to the {DataRelease.tag} release, and deleted "
        f"{', '.join(deleted) or 'no older snapshot'}"
    )
