"""
Exposes `tidemark release`, the CLI entry point behind `mise
release`, driving the resumable, head-pinned release state machine in
`tidemark.tooling.release`.

The help for each parameter sits in its annotation rather than in an `Args`
block, for the reason `tidemark.tooling.cli.logs` sets out.
"""

from contextlib import suppress
from cyclopts   import Parameter
from pathlib    import Path
from sys        import stdin
from typing     import Annotated

from tidemark.tooling.cli.screen import screen


def _terminal_ask(question: str, offered: str, /) -> str:
    """
    Asks `question` on the terminal with Rich's `Prompt`, returning
    `offered` where the answer is empty or input ends.
    """
    from rich.prompt import Prompt
    from rich.text   import Text

    with suppress(EOFError):
        return Prompt.ask(
            Text(question),
            console = screen().console,
            default = offered
        ).strip()
    return offered


def _terminal_prompt(question: str, *, default: bool) -> bool:
    """
    Prompts interactively on a TTY using Rich's `Confirm`, returning `False`
    when no terminal is attached or input ends.
    """
    from rich.prompt import Confirm
    from rich.text   import Text

    if not stdin.isatty():
        return False

    shown = screen()
    with suppress(EOFError):
        return Confirm.ask(
            Text(question),
            console = shown.console,
            default = default
        )
    return False


def release(
    *,
    adopt_asset   : Annotated[
        list[str] | None,
        Parameter(
            help = (
                "Adopt a licensed draft release asset into `manifest.json` "
                "(repeatable)."
            ),
            name = "--adopt-asset"
        )
    ] = None,
    allow_private : Annotated[
        bool,
        Parameter(
            help = (
                "Verify private GHCR data for 2.0.0 only. Repeat --allow-private "
                "on every resume before publication."
            )
        )
    ] = False,
    approve_notes : Annotated[
        bool,
        Parameter(
            help = (
                "Approve the `REVIEW` checkpoint for milestone release notes "
                "and carry-forward dispositions non-interactively."
            )
        )
    ] = False,
    closing       : Annotated[
        Path | None,
        Parameter(
            help = (
                "File holding the released milestone's closing description, "
                "replacing the drafted `closing.md` under "
                "`.cache/release/<version>/`."
            )
        )
    ] = None,
    defer_open    : Annotated[
        bool,
        Parameter(
            help = (
                "Defer open issues and pull requests in the released "
                "milestone into the next milestone."
            )
        )
    ] = False,
    drop_asset    : Annotated[
        list[str] | None,
        Parameter(
            help = (
                "Remove an unrecognized asset from the draft release before "
                "attaching verified assets (repeatable)."
            ),
            name = "--drop-asset"
        )
    ] = None,
    dry_run       : Annotated[
        bool,
        Parameter(
            help = (
                "Rehearse preflight, staging, and proof without mutating "
                "GitHub, GHCR, or git beyond a `git fetch` of `origin/main` "
                "and of a pushed version bump branch, exiting `75` when ready "
                "or `10` when blocked. It writes the "
                "staged assets and the proof under "
                "`.cache/release/` and the proof's replay under "
                "`.cache/replay/staging/`, writes no `state.json` or "
                "`manifest.json`, and keeps no description it drafts."
            )
        )
    ] = False,
    no_wait       : Annotated[
        bool,
        Parameter(
            help = (
                "Exit `75` immediately when `🌊 CI`, `🌊 Draft`, or "
                "`🌊 Pages` `build` is still in progress instead of waiting."
            )
        )
    ] = False,
    opening       : Annotated[
        Path | None,
        Parameter(
            help = (
                "File holding the successor milestone's opening description, "
                "replacing the drafted `opening.md` under "
                "`.cache/release/<version>/`."
            )
        )
    ] = None,
    publish       : Annotated[
        bool,
        Parameter(
            help = (
                "Explicitly cross the irreversible `PUBLISH` checkpoint to "
                "lock the GitHub Immutable Release (`--yes` alone never "
                "publishes)."
            )
        )
    ] = False,
    reason        : Annotated[
        list[str] | None,
        Parameter(
            help = (
                "Justification paired positionally with each `--waive <id>` "
                "(repeatable)."
            )
        )
    ] = None,
    successor     : Annotated[
        str | None,
        Parameter(
            help = (
                "Explicit successor milestone title (`major.minor` or "
                "`major.minor.patch`), asked for at a terminal with the next patch "
                "offered where omitted, and the next minor elsewhere."
            ),
            name = "--next"
        )
    ] = None,
    waive         : Annotated[
        list[str] | None,
        Parameter(
            help = (
                "Waive one carry-forward `journal.json` entry or open "
                "milestone item ID, paired with `--reason <text>` "
                "(repeatable)."
            )
        )
    ] = None,
    yes           : Annotated[
        bool,
        Parameter(
            help = (
                "Accept non-publish prompts automatically without crossing "
                "`PUBLISH` (which always requires `--publish` or interactive "
                "confirmation)."
            )
        )
    ] = False
) -> int:
    """
    Runs the resumable, head-pinned release state machine under
    `.cache/release/<version>/`, advancing through `INIT`, `PREFLIGHT`,
    `STAGE`, `PROVE`, `REVIEW`, `ATTACH`, `PUBLISH`, `ROLLOVER`, and `DONE`.

    Exits with deterministic codes: `0` success, `1` error, `2` usage, `10`
    blocked, `11` checkpoint needed (`REVIEW` or `PUBLISH`), `12` drifted
    head, and `75` waiting (`--no-wait` or `--dry-run`).

    Examples:
        Rehearse preflight and verification without sending changes:

        ```bash
        mise release -- --dry-run
        ```

        Approve notes, defer open milestone items, and stop at `PUBLISH`:

        ```bash
        mise release -- --defer-open --approve-notes
        ```

        Publish the verified immutable release and roll milestones over:

        ```bash
        mise release -- --defer-open --approve-notes --publish
        ```
    """
    from packaging.version import InvalidVersion, Version

    from tidemark.sources.storage.releases import Release
    from tidemark.sources.storage.store    import Store
    from tidemark.tooling.release.state    import ExitCode
    from tidemark.tooling.release.workflow import ReleaseOptions, ReleaseWorkflow

    shown     = screen()
    waive_ids = tuple(waive or ())
    reasons   = tuple(reason or ())

    if len(waive_ids) != len(reasons) or any(not text.strip() for text in reasons):
        shown.errors.print(
            "Each --waive <id> requires a non-empty --reason <text>."
        )
        return int(ExitCode.USAGE)

    parsed_next: Version | None = None
    if successor is not None:
        try:
            parsed_next = Version(successor)
        except InvalidVersion:
            shown.errors.print(
                f"--next {successor!r} is not a valid PEP 440 version."
            )
            return int(ExitCode.USAGE)

    options = ReleaseOptions(
        adopted_assets = tuple(adopt_asset or ()),
        allow_private  = allow_private,
        approve_notes  = approve_notes,
        closing        = closing,
        defer_open     = defer_open,
        drop_assets    = tuple(drop_asset or ()),
        dry_run        = dry_run,
        no_wait        = no_wait,
        opening        = opening,
        publish        = publish,
        successor      = parsed_next,
        waivers        = tuple(zip(waive_ids, reasons, strict=True)),
        yes            = yes
    )

    checkout    = Store.repository()
    media_files = tuple(
        sorted(path for path in checkout.glob(Release.media) if path.is_file())
    )
    workflow = ReleaseWorkflow(
        ask_next    = _terminal_ask if stdin.isatty() else None,
        checkout    = checkout,
        media_files = media_files,
        options     = options,
        prompt      = _terminal_prompt if stdin.isatty() else None
    )
    result = workflow.run()
    for line in result.messages:
        stream = (
            shown.errors
            if result.exit_code in {ExitCode.BLOCKED, ExitCode.DRIFTED, ExitCode.ERROR}
            else shown.console
        )
        stream.print(line)

    return int(result.exit_code)
