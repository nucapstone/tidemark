"""
Drafts and lints milestone release descriptions (`Tidings`, `Description`),
validates successor versions, updates static `releases.json`, and executes
idempotent post-publish milestone rollover: recording `pages_run_id`,
batched GraphQL issue/PR moves, bumping `main` to the next version, and
closing the released milestone without double-dispatching on retry.
"""

from collections.abc   import Callable, Sequence
from itertools         import takewhile
from json              import dumps, loads
from markdown_it       import MarkdownIt
from packaging.version import Version
from pathlib           import Path
from pydantic          import BaseModel
from re                import Pattern, compile, escape, sub
from subprocess        import CalledProcessError
from textwrap          import indent
from tomllib           import TOMLDecodeError, loads as parse_toml
from typing            import ClassVar, Self
from yaml              import safe_load

from tidemark.site.docs.outputs        import Document
from tidemark.sources.storage.oci      import SnapshotManifest
from tidemark.sources.storage.releases import Milestone, Release
from tidemark.sources.storage.store    import Store
from tidemark.tooling.release.hub      import DraftAsset, MilestoneItem, ReleaseHub, ReleaseShell
from tidemark.tooling.release.preflight import (
    Condition, Standing, UnnamedBump, bump_issue
)
from tidemark.tooling.release.state import AssetEntry, RolloverState
from tidemark.tooling.repo.drafts   import Body

RELEASES_JSON = Path("docs/.vitepress/lib/rendered/releases.json")
"""
Tracked static release manifest updated on post-publish rollover so site builds
remain hermetic with zero build-time GitHub API calls.
"""


class Description(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One milestone description file checked by `drafts:lint` and theme bullet
    bounds.
    """

    bounds: ClassVar[range] = range(5, 7)
    """
    Permitted range of theme bullets under the Tidings heading.
    """

    linted: bool
    """
    Whether `drafts:lint` found no blocking violation.
    """

    path: Path
    """
    Path on disk holding the description Markdown.
    """

    text: str
    """
    UTF-8 text of the description file.
    """

    told: int | None
    """
    Number of items taking a tiding, or `None` when freshly drafted by this
    run.
    """

    @property
    def condition(self) -> Condition:
        """
        Checks whether this description is ready, needs review, or is
        refused.
        """
        if self.told is None and not self.wrong:
            return Condition(
                code  = f"notes:{self.path.name}",
                found = f"{self.path}, drafted by this run"
                + (
                    f" with {self.themes} bullets under its Tidings header"
                    if self.over
                    else ""
                ),
                remedy = (
                    f"Merge its bullets into {min(self.bounds)} to {max(self.bounds)} "
                    "themes and rerun with --approve-notes."
                    if self.over
                    else "Review or edit it, then rerun with --approve-notes."
                ),
                standing = Standing.REVIEW
            )

        return Condition(
            code     = f"notes:{self.path.name}",
            found    = self.wrong or f"{self.path} passes drafts:lint",
            remedy   = "Rewrite the description so it passes drafts:lint.",
            standing = Standing.of(self.wrong)
        )

    @property
    def indented(self) -> str:
        """
        Indents each line of `text` by two spaces for plan display.
        """
        return indent(self.text.rstrip("\n"), "  ")

    @property
    def over(self) -> bool:
        """
        Whether the Tidings section carries more bullets than `bounds`
        allows.
        """
        return self.themes > max(self.bounds)

    @property
    def rewritten(self) -> bool:
        """
        Whether the file no longer holds the text read from it.
        """
        return self.read(self.path, self.told).text != self.text

    @property
    def themes(self) -> int:
        """
        Counts top-level list items under `Tidings.header`.
        """
        title  = Tidings.header.partition(" ")[2]
        tokens = iter(MarkdownIt("commonmark").parse(self.text))
        if not any(
            token.type == "inline" and token.content == title for token in tokens
        ):
            return 0
        return sum(
            token.type == "list_item_open" and token.level == 1
            for token in takewhile(lambda token: token.type != "heading_open", tokens)
        )

    @property
    def wrong(self) -> str:
        """
        Describes why this description cannot be sent as-is, or empty if
        valid.
        """
        if not self.linted or not self.text.strip():
            return f"{self.path} fails drafts:lint or holds no text"
        if self.told is None:
            return ""
        carries = f"{self.path} carries {self.themes} bullets under its Tidings header"
        if self.over:
            return (
                f"{carries}, more than the {max(self.bounds)} themes "
                "a description takes"
            )
        if self.themes < min(self.bounds) <= self.told:
            return (
                f"{carries}, fewer than the {min(self.bounds)} themes a milestone of "
                f"{self.told} changes that take a tiding takes"
            )
        return ""

    @staticmethod
    def drafted(path: Path, text: str) -> bool:
        """
        Writes `text` to `path` atomically when `path` does not exist yet.
        """
        if path.exists():
            return False
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(text, encoding="utf-8")
        return True

    @classmethod
    def read(cls, path: Path, told: int | None) -> Self:
        """
        Lints and reads the description file at `path`.
        """
        failing = [
            violation
            for violation in Body.checked(str(path))
            if not violation.candidate
        ]
        return cls(
            linted = not failing,
            path   = path,
            text   = (
                ""
                if any(violation.kind == "unreadable" for violation in failing)
                else path.read_text(encoding="utf-8")
            ),
            told = told
        )

    @staticmethod
    def retitle(path: Path, title: str):
        """
        Renames to `title` the release the drafted first line of `path`
        names, where the file exists and opens on that line.
        """
        if not path.is_file():
            return
        held    = path.read_bytes()
        renamed = sub(
            rb"\A"
            + escape(Tidings.opener.encode()).replace(rb"\{\}", rb"\d+(\.\d+)+"),
            Tidings.opener.format(title).encode(),
            held
        )
        if renamed != held:
            with Store.replacing(path) as partial:
                partial.write_bytes(renamed)


class MainNumbering(BaseModel, extra="forbid", frozen=True):
    """
    What `origin/main`, or a branch bound for it, holds of the numbering
    that follows a release.
    """

    bumped: bool
    """
    Whether it declares the next version.
    """

    recorded: bool
    """
    Whether it declares the next version and its `releases.json` also holds
    the release.
    """

    @property
    def owed(self) -> str:
        """
        Names what a published release still owes.
        """
        if not self.bumped:
            return "version bump"

        return "milestone rollover" if self.recorded else "`releases.json` entry"

    @classmethod
    def read(
        cls,
        checkout : Path,
        shell    : ReleaseShell,
        tag      : str,
        target   : str,
        *,
        ref      : str = "origin/main"
    ) -> Self:
        """
        Reads what the last fetched `ref` holds of the next version `target`
        and of the release `tag`.
        """
        bumped = _declared_version(checkout, ref, shell) == target
        return cls(
            bumped   = bumped,
            recorded = bumped
            and _records_release(
                checkout = checkout,
                ref      = ref,
                shell    = shell,
                tag      = tag
            )
        )


class Tidings(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Labels whose pull requests and issues take no tiding in a drafted
    milestone description, read from `.github/release.yml`.
    """

    header: ClassVar[str] = "### 🌊 Tidings"
    """
    Heading placed above drafted milestone bullets.
    """

    numbered: ClassVar[Pattern[str]] = compile(r"\[\d+\]\s*")
    """
    Leading issue number prefix stripped from pull request titles.
    """

    opener: ClassVar[str] = "The {} release of *Tidemark*."
    """
    First line of a drafted description, naming its release.
    """

    untold: ClassVar[tuple[str, ...]] = ("🦞 Fixes", "⛵ Tooling")
    """
    Changelog categories omitted from milestone tidings.
    """

    left: frozenset[str]
    """
    Label names belonging to `untold` categories.
    """

    @classmethod
    def read(cls, path: Path = Path(".github/release.yml")) -> Self:
        """
        Reads the omitted labels from `.github/release.yml`.
        """
        categories = safe_load(
            path.read_text(encoding="utf-8")
        )["changelog"]["categories"]
        return cls(
            left = frozenset(
                label
                for category in categories
                if category["title"] in cls.untold
                for label in category["labels"]
            )
        )

    def told(self, items: Sequence[MilestoneItem]) -> list[MilestoneItem]:
        """
        Keeps items carrying no label in `left`.
        """
        return [item for item in items if not set(item.labels) & self.left]

    def written(self, items: Sequence[MilestoneItem], title: str) -> str:
        """
        Drafts a milestone description for `title` from `items`.
        """
        bullets = [
            f"- {self.numbered.sub('', item.title, count=1)}"
            for item in self.told(items)
        ]
        return "\n\n".join(
            [
                self.opener.format(title),
                *([self.header, "\n".join(bullets)] if bullets else [])
            ]
        ) + "\n"


def _bump_pr_body(
    *,
    bumped      : bool,
    issue       : int,
    moved       : bool,
    published   : str,
    tag         : str,
    target      : str,
    total_bytes : int
) -> str:
    """
    Formats the body of the pull request that records the published
    release `tag` in `releases.json` and closes the issue numbered `issue`.
    Its summary announces the bump to `target` unless `main` is already
    `bumped`, and its changes list the move to `target` where the branch
    `moved` the package since it left `main`.
    """
    listing = (
        f"the published `{tag}` release in `releases.json`, which the site reads "
        "for each published release's date and size."
    )
    summary = (
        f"Records {listing}"
        if bumped
        else f"Bumps the package to `{target}`, so the merge creates the `{target}` "
        "draft and each later merge refreshes its notes until publishing lands "
        f"the tag. It also records {listing}"
    )
    moves = (
        f"- Moves `[project].version` in `pyproject.toml` to `{target}` "
        "through `uv version`, which writes the same version into `uv.lock`\n"
        if moved
        else ""
    )
    return (
        "### 🌊 Quick Summary\n\n"
        f"{summary}\n\n"
        "---\n\n"
        "### 🗺️ Key Changes\n\n"
        f"{moves}"
        f"- Adds `{tag}` to `{RELEASES_JSON}`, published at `{published}` with "
        f"{total_bytes:,} bytes\n\n"
        "---\n\n"
        "### 🪢 Related Issues\n\n"
        f"- Closes #{issue}\n"
    )


def _declared_version(checkout: Path, ref: str, shell: ReleaseShell) -> str | None:
    """
    Reads `[project].version` from `pyproject.toml` at `ref`, returning
    `None` when unavailable or unparseable.
    """
    try:
        raw = shell.git("show", f"{ref}:pyproject.toml", cwd=checkout)
    except CalledProcessError:
        return None
    if not raw.strip():
        return None
    try:
        table = parse_toml(raw)
    except TOMLDecodeError:
        return None
    project = table.get("project")
    return (
        str(project["version"])
        if isinstance(project, dict) and "version" in project
        else None
    )


def _numbering_issue(
    hub        : ReleaseHub,
    milestone  : int,
    open_items : Sequence[MilestoneItem],
    released   : str,
    successor  : str,
    target     : str,
    *,
    bumped     : bool
) -> tuple[int, str]:
    """
    Finds the issue titled to bump the package to `target`, among
    `open_items` or closed in `milestone`, and files it in `successor` where
    there is none, its body asking for the record of `released` alone where
    `main` is already `bumped`.

    Returns:
        The issue's number and title.
    """
    found = bump_issue(
        [*open_items, *hub.merged_milestone_items(milestone)],
        successor
    )
    if found is not None:
        return found.number, found.title

    title = f"Bump the package to `{target}` so each merge refreshes the release draft"
    owed  = (
        f"`main` already declares `{target}`, so record `{released}`"
        if bumped
        else f"Publishing `{released}` leaves `[project].version` at the version "
        f"it shipped, so move it to `{target}` and record `{released}`"
    )
    return (
        hub.create_issue(
            body      = f"{owed} in `{RELEASES_JSON}` for the site.",
            labels    = ("⛵ tooling",),
            milestone = successor,
            title     = title
        ),
        title
    )


def _push_bump(
    *,
    branch      : str,
    checkout    : Path,
    published   : str,
    shell       : ReleaseShell,
    tag         : str,
    target      : str,
    total_bytes : int
) -> str:
    """
    Puts the bump on `origin`'s `branch`, keeping one already there that is
    ahead of `main`, declares `target`, and records `tag`. Otherwise commits
    on a detached head, on top of any commits `branch` holds that `main`
    lacks, so the push is a fast-forward and no local branch is read or
    moved. Where that head already declares `target`, the commit is titled
    for the record of `tag` alone.

    Returns:
        The commit at the head of `branch`.
    """
    base = bump_base(branch, checkout, shell)
    if MainNumbering.read(
        checkout = checkout,
        ref      = base,
        shell    = shell,
        tag      = tag,
        target   = target
    ).recorded:
        return shell.git("rev-parse", base, cwd=checkout)

    shell.git("checkout", "--detach", base, cwd=checkout)
    update_releases_manifest(
        checkout    = checkout,
        published   = published,
        tag         = tag,
        total_bytes = total_bytes
    )
    shell.run(
        ["uv", "version", target, "--no-locked", "--no-sync"],
        check = True,
        cwd   = checkout
    )
    if shell.git("status", "--porcelain", cwd=checkout):
        shell.git(
            "add",
            "--",
            "pyproject.toml",
            "uv.lock",
            str(RELEASES_JSON),
            cwd = checkout
        )
        shell.git(
            "commit",
            "--quiet",
            "--message",
            (
                f"chore(build): record {tag} in releases.json"
                if _declared_version(checkout, base, shell) == target
                else f"chore(build): bump version to {target} after {tag}"
            ),
            cwd = checkout
        )
    shell.git(
        "push",
        "--quiet",
        "origin",
        f"HEAD:refs/heads/{branch}",
        cwd = checkout
    )
    return shell.git("rev-parse", "HEAD", cwd=checkout)


def _records_release(
    checkout : Path,
    ref      : str,
    shell    : ReleaseShell,
    tag      : str
) -> bool:
    """
    Reports whether `releases.json` at `ref` holds an entry for `tag`.
    """
    try:
        raw = shell.git("show", f"{ref}:{RELEASES_JSON}", cwd=checkout)
    except CalledProcessError:
        return False
    return any(
        isinstance(entry, dict) and entry.get("tag") == tag
        for entry in loads(raw or "[]")
    )


def bump_base(branch: str, checkout: Path, shell: ReleaseShell) -> str:
    """
    Fetches `branch` where `origin` holds it and picks the ref the bump
    commits on.

    Returns:
        `FETCH_HEAD`, the head of `branch`, where it holds commits
        `origin/main` lacks, and `origin/main` otherwise.
    """
    if shell.git("ls-remote", "--heads", "origin", branch, cwd=checkout):
        shell.git("fetch", "--quiet", "origin", branch, cwd=checkout)
        if shell.git("rev-list", "origin/main..FETCH_HEAD", cwd=checkout):
            return "FETCH_HEAD"
    return "origin/main"


def next_milestone_title(released: Milestone, successor: Version | None) -> str:
    """
    Validates optional `--next` and returns the successor milestone title
    (such as `2.1` after `2.0`, or `2.0.1` for a patch milestone).

    Raises:
        ValueError: When `successor` is malformed or not strictly greater
                    than `released.line`.
    """
    if successor is None:
        return released.successor

    allowed_forms = {
        f"{successor.major}.{successor.minor}",
        f"{successor.major}.{successor.minor}.{successor.micro}"
    }
    if str(successor) not in allowed_forms:
        raise ValueError(
            f"--next {successor} must be major.minor or major.minor.patch"
        )
    if successor <= released.line:
        raise ValueError(
            f"--next {successor} must be later than milestone {released.title}"
        )

    return ".".join(map(str, successor.release[: 3 if successor.micro else 2]))


def release_bytes(
    assets   : Sequence[AssetEntry | DraftAsset],
    snapshot : SnapshotManifest | None
) -> int:
    """
    Count the notice once, even though both GitHub and OCI carry it.
    """
    if snapshot is None:
        return sum(asset.size for asset in assets)
    return snapshot.compressed_bytes + sum(
        asset.size for asset in assets if asset.name != Release.notice
    )


def rollover_milestones(
    *,
    checkout     : Path,
    closing_text : str,
    hub          : ReleaseHub,
    opening_text : str,
    pages_run_id : int | None,
    published_at : str,
    released     : Milestone,
    rollover     : RolloverState,
    shell        : ReleaseShell,
    successor    : str,
    total_bytes  : int,
    on_step      : Callable[[RolloverState], None] | None = None
) -> RolloverState:
    """
    Executes post-publish milestone rollover idempotently, persisting each
    step through `on_step`:
    1. Records `pages_run_id` without double-dispatching `🌊 Pages`.
    2. Opens or reuses the successor milestone (`next_milestone`).
    3. Batches open issue & PR moves via GraphQL, skipping already-moved items.
    4. Finds or files the issue that numbers the release, then puts the next
       version and the release's `releases.json` entry on `<N>/version-bump`
       with a pull request closing that issue, reusing an `origin/main` that
       declares that version and records the release, a pushed branch, or an
       open pull request.
    5. Closes the released milestone with `closing_text`, last, so that a
       retry after any earlier failure still reads it as the earliest open
       milestone.

    Raises:
        UnnamedBump: Where `origin/main` lacks the next version or the
                     release's record and several issues are titled to bump
                     the package.
    """
    def _save(progress: RolloverState) -> RolloverState:

        if on_step is not None:
            on_step(progress)
        return progress

    updated = rollover
    if pages_run_id is not None and updated.pages_run_id is None:
        updated = _save(updated.model_copy(update={"pages_run_id": pages_run_id}))

    # Open or reuse successor milestone.
    next_number = updated.next_milestone_number
    if next_number is None:
        existing = {
            milestone.title: milestone for milestone in hub.open_milestones()
        }.get(successor)
        if existing is not None:
            next_number = existing.number
        else:
            next_number = hub.create_milestone(
                successor,
                description = opening_text
            ).number
        updated = _save(
            updated.model_copy(
                update = {
                    "next_milestone"        : successor,
                    "next_milestone_number" : next_number
                }
            )
        )

    # Batch open issue & PR moves via GraphQL.
    already_moved = set(updated.moved_items)
    open_items    = hub.open_items()
    to_move       = [
        item
        for item in open_items
        if not item.within(next_number) and item.number not in already_moved
    ]
    if to_move:
        node_id = hub.milestone_node_id(next_number)
        moved   = hub.move_items_to_milestone(to_move, node_id, next_number)
        updated = _save(
            updated.model_copy(
                update = {"moved_items": tuple(sorted(already_moved.union(moved)))}
            )
        )

    target = Milestone(description=None, number=next_number, title=successor).version
    if updated.bumped_version != target:
        shell.git("fetch", "--quiet", "origin", "main", cwd=checkout)
        main = MainNumbering.read(
            checkout = checkout,
            shell    = shell,
            tag      = released.version,
            target   = target
        )
        bumped = main.bumped
        if main.recorded:
            commit_sha = shell.git("rev-parse", "origin/main", cwd=checkout)
            updated    = _save(
                updated.model_copy(
                    update = {
                        "bumped_branch"  : None,
                        "bumped_commit"  : commit_sha or updated.bumped_commit,
                        "bumped_pr_url"  : None,
                        "bumped_version" : target
                    }
                )
            )
        else:
            try:
                number, title = _numbering_issue(
                    bumped     = bumped,
                    hub        = hub,
                    milestone  = next_number,
                    open_items = open_items,
                    released   = released.version,
                    successor  = successor,
                    target     = target
                )
            except UnnamedBump as error:
                if not bumped:
                    raise
                raise UnnamedBump(
                    f"{error}. `main` already declares `{target}`, but its "
                    f"`{RELEASES_JSON}` lacks `{released.version}`, which a pull "
                    "request closing that issue records"
                ) from error
            branch     = f"{number}/version-bump"
            commit_sha = _push_bump(
                branch      = branch,
                checkout    = checkout,
                published   = published_at,
                shell       = shell,
                tag         = released.version,
                target      = target,
                total_bytes = total_bytes
            )
            pr_url = hub.find_open_pull_request(head=branch)
            if pr_url is None:
                pr_url = hub.create_pull_request(
                    base = "main",
                    body = _bump_pr_body(
                        bumped = bumped,
                        issue  = number,
                        moved  = target != _declared_version(
                            checkout = checkout,
                            ref      = shell.git(
                                "merge-base",
                                "origin/main",
                                commit_sha,
                                cwd = checkout
                            ),
                            shell = shell
                        ),
                        published   = published_at,
                        tag         = released.version,
                        target      = target,
                        total_bytes = total_bytes
                    ),
                    head      = branch,
                    labels    = ("⛵ tooling",),
                    milestone = successor,
                    title     = f"[{number}] {title}"
                )
            updated = _save(
                updated.model_copy(
                    update = {
                        "bumped_branch"  : branch,
                        "bumped_commit"  : commit_sha,
                        "bumped_pr_url"  : pr_url,
                        "bumped_version" : target
                    }
                )
            )

    # Close released milestone.
    if not updated.milestone_closed:
        hub.close_milestone(released.number, description=closing_text)
        updated = _save(updated.model_copy(update={"milestone_closed": True}))

    return updated


def update_releases_manifest(
    *,
    checkout    : Path,
    published   : str,
    tag         : str,
    total_bytes : int
) -> Path:
    """
    Idempotently records published release `tag` in the tracked static
    `docs/.vitepress/lib/rendered/releases.json`, keeping entries sorted
    newest-first with zero duplicates.
    """
    path   = checkout / RELEASES_JSON
    by_tag = {
        str(entry["tag"]): entry
        for entry in (
            loads(path.read_text(encoding="utf-8")) if path.is_file() else []
        )
        if isinstance(entry, dict) and "tag" in entry
    }
    by_tag[tag] = {
        "bytes"     : total_bytes,
        "published" : published,
        "tag"       : tag
    }
    ordered = sorted(
        by_tag.values(),
        key     = lambda entry: Version(str(entry["tag"])),
        reverse = True
    )
    path.parent.mkdir(exist_ok=True, parents=True)
    with Store.replacing(path) as partial:
        partial.write_text(
            Document.laid(f"{dumps(ordered, sort_keys=True)}\n"),
            encoding = "utf-8"
        )
    return path
