"""
Fetches a source's files into `data/`, one subcommand per source, which the
`tidemark fetch` group registers. The `data:swot` task runs `tidemark fetch
swot`.
"""

from earthaccess.exceptions import LoginAttemptFailure
from harmony                import Client

from tidemark.cli.login       import Strategy, cli, reason, refuse
from tidemark.pipeline.config import Days, PipelineConfig
from tidemark.swot.schemas    import Listing, Subset


def swot(*, span: Days) -> int | str:
    """
    Fetches every SWOT pass over the search box from the first day of `span`
    to the last, each cut to the box and to the variables the samples table
    reads, and writes one table of their samples beside them.

    Lists the passes through NASA Earthdata, and downloads each one the
    span's directory under `data/swot/` does not hold yet through the L2
    Cloud Subsetter Harmony runs at PO.DAAC, logging in with the login
    `tidemark login` saved. The collection and the box are the ones the
    settings name.

    Prints how many passes it listed, downloaded, and found already present,
    beside how many samples it wrote and where, and exits 1 when:

    - Earthdata lists no pass over the box during the span
    - A pass has to be downloaded and no login is saved
    - Earthdata rejects the saved login
    - Harmony returns no subset for any pass

    Args:
        span: The first and the last day to fetch, both counted in UTC.
    """
    subset  = Subset.over(PipelineConfig(), span)
    listing = Listing.searched(subset)

    if not listing:
        cli().error_console.print(
            "NASA Earthdata lists no SWOT pass over the box from "
            f"{span.start} to {span.end}"
        )
        return 1

    subset.prepare()
    absent = subset.absent(listing)

    if absent:
        try:
            auth = Strategy.supplied()
        except LoginAttemptFailure as error:
            return refuse(
                problem = f"NASA Earthdata rejected the saved login ({reason(error)}), "
                "so no pass was downloaded."
            )

        if auth is None:
            return refuse(
                problem = "No NASA Earthdata login is saved, so no pass was downloaded."
            )

        subset.download(Client(token=auth.token["access_token"]), absent)

    missing = subset.absent(listing)

    if not subset.passes:
        cli().error_console.print(
            f"Harmony returned no subset for any of the {len(missing)} passes listed"
        )
        return 1

    kept = len(listing) - len(absent)
    line = (
        f"Listed {len(listing)} passes from {span.start} to {span.end}, "
        f"downloading {len(absent) - len(missing)} and keeping {kept} already present, "
        "and wrote "
        f"{subset.write().height:,} samples to {subset.table}"
    )

    if missing:
        return f"{line}, where Harmony returned no subset for {len(missing)} of them"

    return line
