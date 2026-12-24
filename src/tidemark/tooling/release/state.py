"""
Holds the release state machine's persistent records: deterministic
exit codes, linear stages, atomic `.cache/release/<version>/state.json`,
immutable `0o444` `manifest.json`, and the shared atomic `journal.json`
carry-forward ledger between `tidemark update` and `mise release`.
"""

from collections.abc import Iterable, Sequence
from datetime        import UTC, datetime
from enum            import IntEnum, StrEnum, auto
from hashlib         import sha256
from os              import chmod
from pathlib         import Path
from pydantic        import (
    AwareDatetime, BaseModel, Field, ValidationError, model_validator
)
from typing          import ClassVar, Literal, Self

from tidemark.sources.storage.store import Store


class AssetEntry(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One verified asset listed in a release's immutable `manifest.json`.
    """

    name: str
    """
    Filename of the release asset (such as `site.tar`, `NOTICE.md`,
    or `talk-2.0.webm`).
    """

    role: Literal["media", "notice", "site"]
    """
    Classification of the release anchor asset.
    """

    size: int
    """
    Exact file size in bytes.
    """

    sha256: str = Field(pattern=r"^[0-9a-f]{64}$")
    """
    Lowercase hexadecimal SHA-256 digest of the asset bytes.
    """


class Stage(StrEnum):
    """
    Linear stages of a head-pinned release state machine under
    `.cache/release/<version>/`.
    """

    INIT      = auto()
    PREFLIGHT = auto()
    STAGE     = auto()
    PROVE     = auto()
    REVIEW    = auto()
    ATTACH    = auto()
    PUBLISH   = auto()
    ROLLOVER  = auto()
    DONE      = auto()

    @property
    def order(self) -> int:
        """
        Zero-based ordinal of this stage in the linear release sequence.
        """
        return STAGE_ORDER.index(self)

    def reached(self, other: Self) -> bool:
        """
        Checks whether this stage has reached or passed `other`.
        """
        return self.order >= other.order


STAGE_ORDER: tuple[Stage, ...] = (
    Stage.INIT, Stage.PREFLIGHT, Stage.STAGE, Stage.PROVE, Stage.REVIEW,
    Stage.ATTACH, Stage.PUBLISH, Stage.ROLLOVER, Stage.DONE
)
"""
Ordered linear progression of release stages.
"""


class Disposition(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Resolution status of one carry-forward journal record or open milestone
    item reviewed before release.
    """

    id: str
    """
    Identifier of the carry-forward entry or open milestone item.
    """

    kind: Literal["failed_fetch", "held_pack", "open_item", "skipped_rebuild"]
    """
    Category of the item under disposition.
    """

    summary: str
    """
    Human-readable description displayed in preflight and review output.
    """

    reason: str | None = None
    """
    Recorded waiver reason or deferral note, when settled.
    """

    status: Literal["deferred", "unresolved", "waived"] = "unresolved"
    """
    Current standing: `unresolved`, `deferred`, or `waived`.
    """


class ExitCode(IntEnum):
    """
    Deterministic exit statuses returned by `tidemark release` and `mise
    release`.
    """

    BLOCKED    = 10
    CHECKPOINT = 11
    DRIFTED    = 12
    ERROR      = 1
    OK         = 0
    USAGE      = 2
    WAITING    = 75


class JournalEntry(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One carry-forward omission or failure recorded by `tidemark update` and
    surfaced by `mise release`.
    """

    commit: str
    """
    Git commit SHA at which the update recorded this entry.
    """

    detail: str
    """
    Human-readable explanation of the failure, held pack, or skipped rebuild.
    """

    id: str
    """
    Stable identifier used for `--waive <id> --reason <text>` dispositions.
    """

    kind: Literal["failed_fetch", "held_pack", "skipped_rebuild"]
    """
    Category of the carry-forward record.
    """

    recorded_at: AwareDatetime
    """
    UTC timestamp when the entry was recorded.
    """

    subject: str
    """
    Command, pack name, or rebuild target affected by this entry.
    """

    resolved: bool = False
    """
    Whether a subsequent clean update resolved this entry.
    """


class RolloverState(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Idempotent checkpoint fields for post-publish milestone rollover and
    version bump, preventing duplicate dispatches or API calls on retry.
    """

    bumped_branch: str | None = None
    """
    Remote branch name carrying the post-publish version bump commit.
    """

    bumped_commit: str | None = None
    """
    Commit SHA that bumped the repository to the next version.
    """

    bumped_pr_url: str | None = None
    """
    Pull request URL proposing the post-publish version bump against `main`,
    once opened.
    """

    bumped_version: str | None = None
    """
    Next version applied after publishing.
    """

    listed_pr_url: str | None = None
    """
    Pull request URL proposing the published release's entry in
    `releases.json`, once opened.
    """

    milestone_closed: bool = False
    """
    Whether the released milestone has been closed with its closing
    description.
    """

    moved_items: tuple[int, ...] = ()
    """
    Issue and pull request numbers already moved into `next_milestone`.
    """

    next_milestone: str | None = None
    """
    Title of the successor milestone chosen for this release.
    """

    next_milestone_number: int | None = None
    """
    GitHub milestone number of `next_milestone`.
    """

    pages_run_id: int | None = None
    """
    Workflow run ID of the `🌊 Pages` run that built and deployed this
    release commit.
    """


class SealedManifestError(ValueError):
    """
    Raised when a sealed `manifest.json` binds other release contents.
    """


class Waiver(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    An explicit operator waiver recorded for one carry-forward omission or
    open milestone item via `--waive <id> --reason <text>`.
    """

    id: str
    """
    Identifier of the waived journal entry or open item (such as `item:42` or
    `held:coops`).
    """

    reason: str
    """
    Recorded justification explaining why the release proceeds with this
    waiver.
    """

    recorded_at: AwareDatetime
    """
    UTC timestamp when the waiver was recorded.
    """


class Approval(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Digests of what the `REVIEW` checkpoint approved.
    """

    dispositions: str
    """
    SHA-256 digest of the reviewed dispositions.
    """

    notes: str
    """
    SHA-256 digest of the closing and opening descriptions.
    """

    @classmethod
    def of(
        cls,
        closing      : str,
        opening      : str,
        dispositions : Iterable[Disposition] = ()
    ) -> Self:
        """
        Digests the two descriptions and the `dispositions` reviewed with
        them.
        """
        listed = "\0".join(each.model_dump_json() for each in dispositions)
        return cls(
            dispositions = sha256(listed.encode()).hexdigest(),
            notes        = sha256(f"{closing}\0{opening}".encode()).hexdigest()
        )


class Journal(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Atomic carry-forward ledger shared between `tidemark update` and `mise
    release` at `.cache/release/journal.json`.
    """

    filename: ClassVar[str] = "journal.json"
    """
    Filename of the shared carry-forward ledger under `.cache/release/`.
    """

    entries: tuple[JournalEntry, ...] = ()
    """
    Ordered carry-forward records persisted across update retries and commits.
    """

    @property
    def unresolved(self) -> tuple[JournalEntry, ...]:
        """
        Lists entries that remain unresolved and require disposition before
        release.
        """
        return tuple(entry for entry in self.entries if not entry.resolved)

    @classmethod
    def default_path(cls) -> Path:
        """
        Locates the shared carry-forward ledger under `.cache/release/`.
        """
        return Store.cache("release") / cls.filename

    def merged(
        self,
        *,
        commit   : str,
        failures : Sequence[tuple[str, str]] = (),
        held     : Sequence[str]             = (),
        now      : datetime | None           = None,
        skipped  : Sequence[str]             = ()
    ) -> Self:
        """
        Merges one `tidemark update` outcome into the journal. Unresolved
        failures, held packs, and skipped rebuilds persist across retries; a
        clean update with no failures, held packs, or skipped rebuilds marks
        existing entries resolved.

        Args:
            commit: Checkout commit SHA for the update run.
            failures: Pairs of `(command, problem)` for failed fetches.
            held: Pack names held back due to failed fetches.
            now: Optional UTC timestamp override for deterministic tests.
            skipped: Shipped rebuild targets skipped because they read held
                     packs.

        Returns:
            Updated `Journal` instance.
        """
        stamp   = now or datetime.now(UTC)
        indexed = {entry.id: entry for entry in self.entries}

        if not failures and not held and not skipped:
            resolved = tuple(
                entry.model_copy(update={"resolved": True})
                for entry in indexed.values()
            )
            return type(self)(entries=resolved)

        for command, problem in failures:
            entry_id          = f"fetch:{command}"
            indexed[entry_id] = JournalEntry(
                commit      = commit,
                detail      = problem,
                id          = entry_id,
                kind        = "failed_fetch",
                recorded_at = stamp,
                resolved    = False,
                subject     = command
            )

        for pack in held:
            entry_id          = f"held:{pack}"
            indexed[entry_id] = JournalEntry(
                commit = commit,
                detail = f"pack {pack} carried forward prior pins after fetch failure",
                id     = entry_id,
                kind   = "held_pack",
                recorded_at = stamp,
                resolved    = False,
                subject     = pack
            )

        for rebuild in skipped:
            entry_id          = f"skipped:{rebuild}"
            indexed[entry_id] = JournalEntry(
                commit      = commit,
                detail      = f"{rebuild} left as shipped because it reads a held pack",
                id          = entry_id,
                kind        = "skipped_rebuild",
                recorded_at = stamp,
                resolved    = False,
                subject     = rebuild
            )

        return type(self)(entries=tuple(indexed.values()))

    @classmethod
    def read(cls, path: Path | None = None) -> Self:
        """
        Reads the journal from `path` (defaulting to `default_path()`),
        returning an empty journal when missing or unreadable.
        """
        target = path or cls.default_path()
        try:
            return cls.model_validate_json(target.read_bytes())
        except (FileNotFoundError, ValidationError):
            return cls()

    def write(self, path: Path | None = None):
        """
        Writes the journal atomically via `Store.replacing`.
        """
        target = path or self.default_path()
        target.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(target) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class ReleaseManifest(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Immutable `0o444` release manifest written under
    `.cache/release/<version>/manifest.json`, binding one release version to
    its commit, tree, OCI snapshot digest, and anchor assets.
    """

    assets: tuple[AssetEntry, ...]
    """
    Ordered anchor assets attached to the immutable GitHub Release.
    """

    created_at: AwareDatetime
    """
    UTC timestamp when the manifest was sealed.
    """

    head: str
    """
    Pinned Git commit SHA the release tag targets.
    """

    snapshot_digest: str
    """
    Pinned pre-commit OCI data snapshot digest (`sha256:...`).
    """

    snapshot_reference: str
    """
    Full OCI digest reference (`ghcr.io/<owner>/<repo>@sha256:...`).
    """

    tree: str
    """
    Git tree SHA (`head^{tree}`) shared across CI and proof reuse.
    """

    version: str
    """
    Finalized release version (such as `2.0.0`).
    """

    @property
    def asset_names(self) -> frozenset[str]:
        """
        Set of all asset filenames declared in this manifest.
        """
        return frozenset(asset.name for asset in self.assets)

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads a sealed manifest from `path`, returning `None` if missing
        or unreadable.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def sealed(self, path: Path) -> bool:
        """
        Checks whether `path` already holds this manifest's binding (same
        version, head, tree, snapshot, and assets).

        Raises:
            SealedManifestError: When `path` holds different release
                                 contents.
        """
        if not path.exists():
            return False
        existing = self.read(path)
        if existing is not None and (
            existing.version             == self.version
            and existing.head            == self.head
            and existing.tree            == self.tree
            and existing.snapshot_digest == self.snapshot_digest
            and existing.assets          == self.assets
        ):
            return True
        raise SealedManifestError(
            f"immutable manifest already exists at {path} with different "
            f"contents. Move {path.parent} aside, then rerun."
        )

    def write_immutable(self, path: Path):
        """
        Writes this manifest atomically via `Store.replacing` and seals it
        read-only at `0o444`. If `path` already holds an identical binding
        (same version, head, tree, snapshot, and assets), leaves it intact;
        otherwise refuses to overwrite an immutable manifest.

        Raises:
            SealedManifestError: When `path` already exists with different
                                 release contents.
        """
        if self.sealed(path):
            return

        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )
            chmod(partial, 0o444)


class ReleaseState(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Resumable, head-pinned state persisted under
    `.cache/release/<version>/state.json`, strictly separate from
    `.cache/oci/` and `.cache/releases/` snapshot caches.
    """

    head: str
    """
    Pinned commit SHA of `origin/main` established at `INIT`.
    """

    tree: str
    """
    Git tree SHA (`head^{tree}`) of `head`.
    """

    updated_at: AwareDatetime
    """
    UTC timestamp of the last state transition.
    """

    version: str
    """
    Finalized release version managed by this state record (such as `2.0.0`).
    """

    adopted_assets: tuple[str, ...] = ()
    """
    Draft asset names explicitly adopted into the release manifest.
    """

    announced: dict[str, bool | str | None] | None = None
    """
    Parts of the draft, keyed as `DraftRelease.announced`, that `PUBLISH`
    compares the draft with, set when `REVIEW` first stops or passes a new
    approval and replaced by each run that reaches `PUBLISH`.
    """

    approval: Approval | None = None
    """
    What was approved at `REVIEW`, by `--approve-notes`, `--yes`, or the
    prompt.
    """

    defer_open: bool = False
    """
    Whether open milestone issues and pull requests are deferred to rollover.
    """

    dropped_assets: tuple[str, ...] = ()
    """
    Unrecognized draft asset names approved for removal via `--drop-asset`.
    """

    private_snapshot: bool = False
    """
    Require fresh consent for private verification on each unpublished resume.
    """

    published: bool = False
    """
    Whether the GitHub Release has been published and locked immutably.
    """

    pushed_snapshot: bool = False
    """
    Whether the push and initial registry check completed.
    """

    rollover: RolloverState = RolloverState()
    """
    Idempotent post-publish rollover progress.
    """

    site_run_id: int | None = None
    """
    `🌊 Pages` workflow run ID whose `build` job supplied `site.tar`.
    """

    stage: Stage = Stage.INIT
    """
    Current or last completed stage of the release workflow.
    """

    verified_attestation: bool = False
    """
    Whether Sigstore release attestation verification (`gh release verify`)
    succeeded after publishing.
    """

    waivers: tuple[Waiver, ...] = ()
    """
    Explicit waivers recorded via `--waive <id> --reason <text>`.
    """

    @property
    def waived_by_id(self) -> dict[str, Waiver]:
        """
        Maps each waived disposition ID to its `Waiver` record.
        """
        return {waiver.id: waiver for waiver in self.waivers}

    def advance(
        self,
        stage     : Stage,
        *,
        now       : datetime | None = None,
        **updates : object
    ) -> Self:
        """
        Returns a new state advanced to `stage` with `updates` applied and
        `updated_at` refreshed.
        """
        return self.model_copy(
            update = {
                "stage"      : stage,
                "updated_at" : now or datetime.now(UTC),
                **updates
            }
        )

    @staticmethod
    def directory(version: str, root: Path | None = None) -> Path:
        """
        Returns `.cache/release/<version>/` (or `<root>/<version>/`),
        isolated from `.cache/oci/` and `.cache/releases/`.
        """
        return (root or Store.cache("release")) / version

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads a state record from `path`, returning `None` if absent or
        invalid.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    @model_validator(mode="before")
    @classmethod
    def unapproved(cls, saved: object) -> object:
        """
        Drops the `notes_approved` flag a saved record may hold, which
        carries no digest of what was approved, so the record loads as not
        approved.
        """
        if not isinstance(saved, dict):
            return saved
        return {key: value for key, value in saved.items() if key != "notes_approved"}

    def with_waivers(
        self,
        pairs : Iterable[tuple[str, str]],
        *,
        now   : datetime | None = None
    ) -> Self:
        """
        Merges `(id, reason)` waiver pairs into `self.waivers`, preserving
        earlier waivers.
        """
        stamp   = now or datetime.now(UTC)
        indexed = {waiver.id: waiver for waiver in self.waivers}
        for waiver_id, reason in pairs:
            indexed[waiver_id] = Waiver(
                id          = waiver_id,
                reason      = reason,
                recorded_at = stamp
            )
        return self.model_copy(
            update = {
                "updated_at" : stamp,
                "waivers"    : tuple(indexed.values())
            }
        )

    def write(self, path: Path):
        """
        Persists this state atomically via `Store.replacing`.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )
