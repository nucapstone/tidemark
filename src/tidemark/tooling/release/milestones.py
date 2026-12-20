"""
Drafts and lints milestone release descriptions (`Tidings`, `Description`),
validates successor versions, updates static `releases.json`, and executes
idempotent post-publish milestone rollover: batched GraphQL issue/PR moves,
closing the released milestone, recording `pages_run_id`, and bumping `main`
to the next PEP 440 `.dev0` version without double-dispatching on retry.
"""

from collections.abc   import Sequence
from itertools         import takewhile
from json              import dumps, loads
from markdown_it       import MarkdownIt
from packaging.version import Version
from pathlib           import Path
from pydantic          import BaseModel
from re                import Pattern, compile
from textwrap          import indent
from typing            import ClassVar, Self
from yaml              import safe_load

from tidemark.site.docs.outputs         import Document
from tidemark.sources.storage.releases  import Milestone
from tidemark.sources.storage.store     import Store
from tidemark.tooling.release.hub       import MilestoneItem, ReleaseHub, ReleaseShell
from tidemark.tooling.release.preflight import Condition, Standing, read_pyproject_version
from tidemark.tooling.release.state     import RolloverState
from tidemark.tooling.repo.drafts       import Body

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
                f"The {title} release of *Tidemark*.",
                *([self.header, "\n".join(bullets)] if bullets else [])
            ]
        ) + "\n"


def next_dev_version(milestone_title: str) -> str:
    """
    Computes the PEP 440 `.dev0` version corresponding to `milestone_title`
    (for example `2.1` -> `2.1.0.dev0`, `2.0.1` -> `2.0.1.dev0`).
    """
    parsed = Version(milestone_title)
    return f"{parsed.major}.{parsed.minor}.{parsed.micro}.dev0"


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
    total_bytes  : int
) -> RolloverState:
    """
    Executes post-publish milestone rollover idempotently:
    1. Records `pages_run_id` without double-dispatching `🌊 Pages`.
    2. Opens or reuses the successor milestone (`next_milestone`).
    3. Batches open issue & PR moves via GraphQL, skipping already-moved items.
    4. Closes the released milestone with `closing_text`.
    5. Updates `releases.json` and bumps `main` to the next `.dev0` version.
    """
    updated = rollover
    if pages_run_id is not None and updated.pages_run_id is None:
        updated = updated.model_copy(update={"pages_run_id": pages_run_id})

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
        updated = updated.model_copy(
            update = {
                "next_milestone"        : successor,
                "next_milestone_number" : next_number
            }
        )

    # Batch open issue & PR moves via GraphQL.
    already_moved = set(updated.moved_items)
    to_move       = [
        item
        for item in hub.open_items()
        if not item.within(next_number) and item.number not in already_moved
    ]
    if to_move:
        node_id = hub.milestone_node_id(next_number)
        moved   = hub.move_items_to_milestone(to_move, node_id, next_number)
        updated = updated.model_copy(
            update = {"moved_items": tuple(sorted(already_moved.union(moved)))}
        )

    # Close released milestone.
    if not updated.milestone_closed:
        hub.close_milestone(released.number, description=closing_text)
        updated = updated.model_copy(update={"milestone_closed": True})

    # Update releases.json & bump main to next .dev0 without double-dispatch.
    target_dev = next_dev_version(successor)
    if updated.bumped_version != target_dev:
        update_releases_manifest(
            checkout    = checkout,
            published   = published_at,
            tag         = released.version,
            total_bytes = total_bytes
        )
        if read_pyproject_version(checkout) != target_dev:
            shell.run(
                ["uv", "version", target_dev, "--no-locked", "--no-sync"],
                check = True,
                cwd   = checkout
            )

        commit_sha = updated.bumped_commit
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
                f"chore: bump version to {target_dev} after {released.version}",
                cwd = checkout
            )
            commit_sha = shell.git("rev-parse", "HEAD", cwd=checkout)
            shell.git("push", "--quiet", "origin", "HEAD:main", cwd=checkout)

        updated = updated.model_copy(
            update = {
                "bumped_commit"  : commit_sha,
                "bumped_version" : target_dev
            }
        )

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
