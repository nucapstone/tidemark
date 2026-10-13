"""
Publishes what a fetch gathered for a teammate's clone to start from,
one noun per kind. The `data:publish:gauges` task runs `tidemark publish
gauges`.
"""

from github   import GithubException
from requests import RequestException
from tarfile  import TarError

from tidemark.cli.consoles      import cli
from tidemark.gauges.catalog    import Catalog
from tidemark.gauges.exceptions import Unpublished, Unseeded
from tidemark.gauges.snapshot   import DataRelease, Snapshot
from tidemark.storage.store     import Store


def gauges(*, dry_run: bool = False) -> int | str:
    """
    Packs every NOAA station's series under `data/gauges/` into a snapshot
    at `data/snapshots/gauges-YYYY-MM-DD.tar`, a plain tar of each station's
    manifest, recorded monthly means, and months with every entry's time,
    owner, and group cleared, and publishes it on the project's `data`
    release, read with `GH_TOKEN`, `GITHUB_TOKEN`, or a `gh` login.

    Before sending anything it refuses the snapshot where a station lacks a
    month the CO-OPS data inventory lists, where a station is fetched with
    another request than the newest snapshot on the release records, where
    a month that snapshot holds is missing, or where the release already
    holds a snapshot of its name, printing one line for each and exiting 1,
    a dry run as much as a publish. It then uploads the snapshot, creating
    the release as a prerelease never marked latest where the repository has
    none, and deletes every older snapshot the release holds once the upload
    lands. It prints one line naming the snapshot, its size, how many months
    of how many stations it holds, and each older snapshot it deleted, or
    under `--dry-run` each snapshot it would replace. It also exits 1 where
    no login reads the repository, the newest snapshot downloaded differs
    from the digest GitHub lists, or GitHub or the CO-OPS data inventory
    answers a request with an error.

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
    stations = Catalog.shipped().noaa
    snapshot = Snapshot.packed(
        Store().snapshots,
        [series for series in stations if series.ranges.held]
    )

    try:
        release  = DataRelease.reached(offered=False)
        withheld = [
            *(gap for series in stations if (gap := series.gap) is not None),
            *release.lost(snapshot),
            *release.clashes(snapshot)
        ]

        if withheld:
            raise Unpublished("\n".join(withheld))

        if dry_run:
            replaced = ", ".join(
                asset.name for asset in release.snapshots
            ) or "no snapshot"

            return (
                f"{snapshot.line}, which would replace {replaced} on the "
                f"{DataRelease.tag} release, and sent nothing"
            )

        deleted = release.publish(snapshot)
    except (
        GithubException, RequestException, TarError, Unpublished, Unseeded
    ) as refused:
        cli().error_console.print(str(refused))
        return 1

    return (
        f"{snapshot.line}, uploaded it to the {DataRelease.tag} release, and deleted "
        f"{', '.join(deleted) or 'no older snapshot'}"
    )
