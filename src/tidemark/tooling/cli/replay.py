"""
Replays a release's data and site from a clone of its tag, or the working
tree's changes. The `site:replay` task runs this command.
"""

from cyclopts     import Parameter
from os           import EX_TEMPFAIL, environ
from pathlib      import Path
from rich.console import Console
from subprocess   import CalledProcessError, Popen, run
from threading    import Event, Thread
from typing       import Annotated

from tidemark.sources.storage.atomic     import locked
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.tooling.repo.replays       import Replay, ReplayScope


def execute(replayed: Replay) -> int:
    """
    Keep the same clone, options, receipt, and results through the verdict.
    """
    check, only = replayed.checking, replayed.only
    source, tag = replayed.source, replayed.tag
    try:
        replayed.prepare()
    except Unseeded as error:
        Console(highlight=False, stderr=True).print(str(error))
        return 1

    stepping = environ | {
        "REPLAYED"       : str(replayed.directory),
        "REPLAYED_CHECK" : "1" if check else "",
        "REPLAYED_FROM"  : str(source.resolve()) if source is not None else "",
        "REPLAYED_OCI"   : "1" if replayed.oci else "",
        "REPLAYED_ONLY"  : str(only) if only is not None else "",
        "REPLAYED_TAG"   : tag or ""
    }

    abort = Event()
    install_err: list[BaseException] = []

    def _run_install():

        try:
            replayed.install(abort=abort)
        except BaseException as error:
            install_err.append(error)
            abort.set()

    with Popen(["mise", "run", "site:replay:seed"], env=stepping) as seeding:
        installer = Thread(daemon=True, target=_run_install)
        installer.start()

        while seeding.poll() is None and installer.is_alive():
            installer.join(timeout=0.05)

        if install_err and seeding.poll() is None:
            seeding.terminate()
            seeding.wait()
        elif seeding.returncode:
            abort.set()

        installer.join()

    if install_err:
        error = install_err[0]
        if isinstance(error, CalledProcessError):
            Console(highlight=False, stderr=True).print(
                f"Replay install failed: {error}"
            )
            return 1
        raise error

    if seeding.returncode:
        return 1

    for step in ("check", "build", "compare") if replayed.needs_site else ("check",):
        if run(["mise", "run", f"site:replay:{step}"], env=stepping).returncode:
            return 1

    named = tag or "the working tree"
    try:
        failed  = replayed.failed
        methods = {
            result["verdict"]
            for result in replayed.verification.get("checks", {}).values()
        }
        unfed = replayed.unfed if replayed.needs_site else 0
    except (OSError, ValueError) as error:
        Console(highlight=False, stderr=True).print(str(error))
        return 1
    passed = (
        "with the audited correction" if "erratum" in methods
        else "within numerical limits" if "numerical" in methods
        else "every check"
    )
    verdict = (
        f"Replay of {named} failed: {', '.join(failed)}" if failed
        else f"Replay of {named} passed {passed}"
    )
    print(
        f"{verdict}, and {unfed:,} files that differ feed no visual" if unfed
        else verdict,
        flush = True
    )
    if failed:
        err = Console(highlight=False, stderr=True)
        for name, outcome in replayed.failed_checks.items():
            err.print(f"  {name} ({outcome.command}):")
            for line in outcome.lines:
                err.print(f"    {line}")

    if replayed.needs_site:
        if not (replayed.vacant() if check else replayed.serve()):
            return EX_TEMPFAIL

    return int(bool(failed))


def replay(
    tag    : Annotated[str | None, Parameter(
        help = "The release to replay, by its tag."
    )] = None,
    *,
    check  : Annotated[bool, Parameter(
        help = (
            "Print the verdict and serve nothing, comparing against "
            "`site-index.json` when available and checking only that no other "
            "process holds a port the replay serves on."
        )
    )] = False,
    oci    : Annotated[bool, Parameter(
        help = (
            "Require an OCI snapshot for data. Exit 1 if the snapshot or its layers "
            "are unavailable. Supply a tag or --from and omit --only site."
        ),
        name = "--from-oci"
    )] = False,
    only   : Annotated[ReplayScope | None, Parameter(
        help = (
            "Restrict the replay to one subset: `schedule`, `catalog`, `site`, "
            "or `data`, skipping `site:install` and site build for data-only subsets."
        )
    )] = None,
    source : Annotated[Path | None, Parameter(
        help = (
            "Replay offline from a local staging directory holding an OCI layout, "
            "packed archives, or site artifacts."
        ),
        name = "--from"
    )] = None
) -> int:
    """
    Replays the release `tag` names, or the working tree's changes where
    it names none, in a clone of the tag kept under `.cache/replay/`, or
    in a clone over the local store where no tag is given. Prepares the
    clone, runs `site:replay:seed` concurrently with clone installation
    (failing fast in either direction), then runs `site:replay:check`
    and, unless `--only` names a data-only subset, `site:replay:build` and
    `site:replay:compare`. Prints whether every check passed, prints each
    failing check's output lines directly, beside how many differing files
    feed no visual, and serves the rebuild beside the release's site unless
    `--check` or a data-only `--only` subset is given.

    Exits 1 where a step fails or a check failed, and 75, the `EX_TEMPFAIL`
    of `sysexits.h`, where another process holds a port the replay serves
    on.

    Examples:
        Replay a release, then serve its rebuild beside its site:

        ```bash
        tidemark replay 1.2.0
        ```

        Replay the working tree's changes and print the verdict, serving
        nothing:

        ```bash
        tidemark replay --check
        ```

        Replay only the station catalog check without installing the site:

        ```bash
        tidemark replay 2.0.0 --only catalog --check
        ```

        Replay offline from a local staging directory:

        ```bash
        tidemark replay --from data/packs --check
        ```

        Require the release's OCI snapshot for data:

        ```bash
        tidemark replay 1.2.0 --from-oci --check
        ```
    """
    if oci and tag is None and source is None:
        Console(highlight=False, stderr=True).print(
            "--from-oci replays a tag or a --from staging directory, since a replay "
            "of the working tree reads the local store"
        )
        return 1

    if oci and only is ReplayScope.SITE:
        Console(highlight=False, stderr=True).print(
            "--from-oci requires data seeding, which --only site skips"
        )
        return 1

    replayed = Replay(
        checking = check,
        oci      = oci,
        only     = only,
        source   = source,
        tag      = tag
    )
    invocation = replayed.directory / ".invocation"
    invocation.mkdir(exist_ok=True, parents=True)
    with locked(invocation):
        return execute(replayed)
