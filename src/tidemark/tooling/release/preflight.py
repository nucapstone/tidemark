"""
Runs head-pinned release preflight checks: `pyproject.toml` version
alignment, earliest open milestone, single-draft uniqueness, checkout
cleanliness, `data.toml` and local `data/`/`OciLayout` integrity,
`licenses.toml` coverage (including first-class `talk-*.webm` media),
fail-closed handling of unrecognized draft assets, tree-matched `🌊 CI`
reuse keyed by `head^{tree}`, `🌊 Draft`/`🌊 Pages` status, the open version
bump issue, and carry-forward `journal.json` plus open milestone item
dispositions (`--defer-open`, `--waive <id> --reason <text>`).
"""

from collections.abc import Callable, Collection, Mapping
from enum            import StrEnum, auto
from pathlib         import Path, PurePosixPath
from pydantic        import BaseModel
from re              import IGNORECASE, escape, match
from tomllib         import loads as parse_toml

from tidemark.site.citations.licenses  import Licensing
from tidemark.sources.storage.oci      import OciLayout, SnapshotManifest
from tidemark.sources.storage.releases import Milestone, Packed, Release, Tar
from tidemark.sources.storage.store    import Store
from tidemark.tooling.release.hub       import (
    DraftRelease, MilestoneItem, ReleaseHub, ReleaseShell, WorkflowRunInfo
)
from tidemark.tooling.release.state     import Disposition, Journal, Waiver

type PackedRecords = Mapping[Tar, Packed] | Callable[[], Mapping[Tar, Packed]]


BUILD_JOB_KEY  = "Build"
CI_WORKFLOW    = "ci.yml"
DRAFT_WORKFLOW = "draft.yml"
PAGES_ARTIFACT = "github-pages"
PAGES_WORKFLOW = "pages.yml"
"""
Workflow filenames and artifact/job markers inspected during preflight.
"""


class Standing(StrEnum):
    """
    Outcome category of a single preflight condition.
    """

    READY   = auto()
    REFUSED = auto()
    REVIEW  = auto()
    WAITING = auto()

    @classmethod
    def of(cls, refused: object) -> "Standing":
        """
        Maps a truthy failure flag to `REFUSED` and a falsy value to
        `READY`.
        """
        return cls.REFUSED if refused else cls.READY


class UnnamedBump(RuntimeError):
    """
    Raised where several issues are titled to bump the package to one
    release.
    """


class Condition(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    One preflight check result with its diagnostic summary, remedy, and
    standing.
    """

    code: str
    """
    Short machine-readable key identifying this check.
    """

    found: str
    """
    Human-readable description of what preflight observed.
    """

    remedy: str
    """
    Actionable next step when `standing` is not `READY`.
    """

    standing: Standing
    """
    Whether the condition is ready, waiting, awaiting review, or refused.
    """

    @property
    def refused(self) -> bool:
        """
        Whether this condition blocks the release.
        """
        return self.standing is Standing.REFUSED

    @property
    def shown(self) -> str:
        """
        Formats this condition as a single status line.
        """
        suffix = (
            f". {self.remedy}"
            if self.standing in {Standing.REFUSED, Standing.REVIEW, Standing.WAITING}
            else ""
        )
        return f"{self.standing}: {self.found}{suffix}"

    @property
    def waiting(self) -> bool:
        """
        Whether this condition is waiting on an in-progress workflow run.
        """
        return self.standing is Standing.WAITING


class PreflightReport(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Aggregated result of all release preflight checks against one head
    commit.
    """

    conditions: tuple[Condition, ...]
    """
    Ordered preflight conditions checked for this release.
    """

    head: str
    """
    Pinned `origin/main` commit SHA inspected.
    """

    milestone: Milestone
    """
    Earliest open milestone being released.
    """

    tree: str
    """
    Git tree SHA (`head^{tree}`) of `head`.
    """

    version: str
    """
    Release version targeted by `milestone`.
    """

    ci_run: WorkflowRunInfo | None = None
    """
    Newest tree-matched `🌊 CI` run for `tree`, if any.
    """

    dispositions: tuple[Disposition, ...] = ()
    """
    Carry-forward journal entries and open milestone items beside their
    resolution status.
    """

    draft: DraftRelease | None = None
    """
    Unique unpublished draft release for `version`, or `None` when already
    published or missing.
    """

    draft_run: WorkflowRunInfo | None = None
    """
    Newest `🌊 Draft` run on `head`, if any.
    """

    media_assets: tuple[str, ...] = ()
    """
    First-class non-pack media assets (`talk-*.webm`) present on the draft.
    """

    pages_build_done: bool = False
    """
    Whether the `build` job of `pages_run` has succeeded and carries
    `github-pages`.
    """

    pages_run: WorkflowRunInfo | None = None
    """
    Newest `🌊 Pages` run on `head`, if any.
    """

    published_release: DraftRelease | None = None
    """
    Published release carrying `version`, when resuming post-publish rollover.
    """

    unrecognized_assets: tuple[str, ...] = ()
    """
    Draft asset filenames neither pinned by the release nor adopted/dropped.
    """

    @property
    def blocked(self) -> bool:
        """
        Whether any condition is refused.
        """
        return bool(self.refused)

    @property
    def refused(self) -> tuple[Condition, ...]:
        """
        All conditions with standing `REFUSED`.
        """
        return tuple(cond for cond in self.conditions if cond.refused)

    @property
    def waiting(self) -> tuple[Condition, ...]:
        """
        All conditions with standing `WAITING`.
        """
        return tuple(cond for cond in self.conditions if cond.waiting)


def _newest_run(
    filename : str,
    runs     : Collection[WorkflowRunInfo]
) -> WorkflowRunInfo | None:
    """
    Picks the newest workflow run whose workflow file basename equals
    `filename`.
    """
    matching = [run for run in runs if Path(run.path).name == filename]
    return max(matching, default=None, key=lambda run: run.id)


def _pages_build_completed(
    hub       : ReleaseHub,
    pages_run : WorkflowRunInfo | None
) -> bool:
    """
    Returns whether `pages_run`'s `build` job has completed successfully
    and the `github-pages` artifact is available, without waiting for
    deployment.
    """
    if pages_run is None:
        return False
    jobs      = hub.run_jobs(pages_run.id)
    build_job = next(
        (job for job in jobs if BUILD_JOB_KEY.lower() in job.name.lower()),
        None
    )
    if build_job is None:
        return pages_run.passed and PAGES_ARTIFACT in hub.run_artifacts(pages_run.id)
    return build_job.passed and PAGES_ARTIFACT in hub.run_artifacts(pages_run.id)


def build_dispositions(
    journal    : Journal,
    milestone  : Milestone,
    open_items : Collection[MilestoneItem],
    *,
    defer_open : bool                 = False,
    waivers    : Mapping[str, Waiver] = ()
) -> tuple[Disposition, ...]:
    """
    Builds carry-forward dispositions combining unresolved `journal.json`
    entries and open issues/PRs currently assigned to `milestone`.
    """
    waived = dict(waivers)
    dispositions: list[Disposition] = []

    for entry in journal.unresolved:
        waiver = waived.get(entry.id)
        dispositions.append(
            Disposition(
                id      = entry.id,
                kind    = entry.kind,
                reason  = waiver.reason if waiver else None,
                status  = "waived" if waiver else "unresolved",
                summary = f"{entry.subject}: {entry.detail}"
            )
        )

    for item in sorted(open_items, key=lambda entry: entry.number):
        if not item.within(milestone.number):
            continue
        item_id = f"item:{item.number}"
        waiver  = waived.get(item_id)
        if waiver is not None:
            status, reason = "waived", waiver.reason
        elif defer_open:
            status, reason = "deferred", "deferred to next milestone via --defer-open"
        else:
            status, reason = "unresolved", None
        kind_label = "PR" if item.is_pr else "issue"
        dispositions.append(
            Disposition(
                id      = item_id,
                kind    = "open_item",
                reason  = reason,
                status  = status,
                summary = (
                    f"open {kind_label} #{item.number} in milestone "
                    f"{milestone.title}: {item.title}"
                )
            )
        )

    return tuple(dispositions)


def bump_issue(
    items     : Collection[MilestoneItem],
    successor : str
) -> MilestoneItem | None:
    """
    Finds the issue, titled *"Bump the package to ..."*, whose number names
    the branch that moves the package to the release of the `successor`
    milestone.

    Returns:
        The one issue among `items` so titled, or `None` where none is.

    Raises:
        UnnamedBump: Where several are.
    """
    version = Milestone(description=None, number=0, title=successor).version
    titled  = rf"bump the package to `?{escape(version)}(?!\.?\d)"
    found   = [
        item
        for item in items
        if item.issue and match(titled, item.title, IGNORECASE)
    ]
    if len(found) > 1:
        numbers = ", ".join(f"#{item.number}" for item in found)
        raise UnnamedBump(
            f"the version bump takes one issue titled "
            f'"Bump the package to `{version}`", and {numbers} are'
        )
    return next(iter(found), None)


def classify_draft_assets(
    draft          : DraftRelease,
    licensing      : Licensing,
    *,
    adopted_assets : Collection[str] = (),
    drop_assets    : Collection[str] = ()
) -> tuple[tuple[str, ...], tuple[str, ...]]:
    """
    Classifies every asset currently attached to `draft` into first-class
    non-pack media (`talk-*.webm`) and unrecognized assets that fail closed.

    Recognized anchor assets (`site.tar`, `NOTICE.md`) are always
    allowed. Media matching `talk-*.webm` are first-class when covered by
    `licenses.toml`. Any other asset is unrecognized unless scheduled for
    removal via `--drop-asset`.

    Returns:
        `(media_assets, unrecognized_assets)` as sorted tuples.
    """
    anchor              = {Release.notice, Release.site}
    dropped             = set(drop_assets)
    media   : list[str] = []
    unknown : list[str] = []

    for asset in draft.assets:
        name = asset.name
        if name in anchor or name in dropped:
            continue
        if is_media_asset(name):
            if licensing.lacking(assets=[name], files=()):
                unknown.append(name)
            else:
                media.append(name)
            continue
        unknown.append(name)

    return tuple(sorted(media)), tuple(sorted(unknown))


def is_media_asset(name: str) -> bool:
    """
    Checks whether `name` matches the first-class non-pack media pattern
    (`talk-*.webm`).
    """
    return (
        PurePosixPath(name).name == name
        and PurePosixPath(name).full_match(Release.media)
    )


def read_pyproject_version(checkout: Path) -> str:
    """
    Reads `[project].version` from `checkout / 'pyproject.toml'`.
    """
    table = parse_toml((checkout / "pyproject.toml").read_text(encoding="utf-8"))
    return str(table["project"]["version"])


def select_run(runs: Collection[WorkflowRunInfo]) -> WorkflowRunInfo | None:
    """
    Prefers the newest passing workflow run in `runs`, falling back to the
    newest non-passing or in-progress run when none has passed.
    """
    passing = [run for run in runs if run.passed]
    if passing:
        return max(passing, key=lambda run: run.id)
    return max(runs, default=None, key=lambda run: run.id)


def tagged_commit(checkout: Path, shell: ReleaseShell, tag: str) -> str | None:
    """
    Reads the commit that `tag` names on `origin`, peeling an annotated tag.

    Returns:
        The commit, or `None` where `origin` has no such tag.
    """
    ref = f"refs/tags/{tag}"
    # The peeled `^{}` line of an annotated tag follows the tag's own.
    listed = shell.git("ls-remote", "origin", ref, f"{ref}^{{}}", cwd=checkout).split()
    return listed[-2] if listed else None


def taken_successor(
    checkout  : Path,
    hub       : ReleaseHub,
    shell     : ReleaseShell,
    successor : str
) -> str:
    """
    Names what already holds the version of the `successor` milestone, a
    release or a tag on `origin`.

    Returns:
        The refusal, or an empty string where nothing holds the version.
    """
    version = Milestone(description=None, number=0, title=successor).version
    held    = [
        name
        for name, found in (
            ("a release", hub.releases_for(version)),
            ("a tag", tagged_commit(checkout, shell, version))
        )
        if found
    ]
    return f"--next {successor} already has {' and '.join(held)}" if held else ""


def verify_pre_publish(
    *,
    checkout        : Path,
    draft           : DraftRelease,
    head            : str,
    hub             : ReleaseHub,
    manifest_assets : Mapping[str, str],
    milestone       : Milestone,
    shell           : ReleaseShell,
    successor       : str,
    tree            : str
) -> list[str]:
    """
    Re-verifies `pyproject.toml`, earliest open milestone, at most one bump
    issue for `successor`, no release or tag on the version of `successor`,
    a single draft carrying every manifest asset under its SHA-256 digest
    beside the title, body, and prerelease flag `draft` held, passing `🌊
    CI` for `tree`, passing `🌊 Draft` for `head`, the version's tag absent
    or on `head`, and `origin/main` equal to pinned `head` immediately
    before publishing.

    Returns:
        List of blocking error messages (empty when safe to publish).
    """
    errors: list[str] = []
    version           = milestone.version

    declared = read_pyproject_version(checkout)
    if declared != version:
        errors.append(
            f"pyproject.toml declares {declared}, expected {version}"
        )

    opened = Milestone.earliest(hub.open_milestones())
    if opened is None or opened.version != version:
        errors.append(
            f"earliest open milestone is {opened.version if opened else 'none'}, "
            f"expected {version}"
        )

    try:
        bump_issue(hub.open_items(), successor)
    except UnnamedBump as error:
        errors.append(str(error))

    if taken := taken_successor(
        checkout  = checkout,
        hub       = hub,
        shell     = shell,
        successor = successor
    ):
        errors.append(taken)

    if (tagged := tagged_commit(checkout, shell, version)) not in (None, head):
        errors.append(f"tag {version} is on {tagged}, not {head}")

    releases = hub.releases_for(version)
    drafts   = [release for release in releases if release.draft]
    if any(release.published for release in releases):
        errors.append(f"{version} was already published")
    elif len(drafts) != 1:
        errors.append(f"expected 1 draft for {version}, found {len(drafts)}")
    else:
        if edited := drafts[0].edited_since(draft.announced):
            errors.append(
                f"draft {version} changed during this run: {', '.join(edited)}. "
                "Review it, then rerun."
            )
        carried = drafts[0].by_name
        if extra := sorted(carried.keys() - manifest_assets.keys()):
            errors.append(
                f"draft {version} holds unexpected assets: {', '.join(extra)}"
            )
        missing = [
            name
            for name, hexdigest in manifest_assets.items()
            if name not in carried or not carried[name].holds(hexdigest)
        ]
        if missing:
            errors.append(
                f"draft {version} lacks verified assets: {', '.join(sorted(missing))}"
            )

    ci_run = select_run(hub.workflow_runs_for_tree(CI_WORKFLOW, tree=tree))
    if ci_run is None or not ci_run.passed:
        status = ci_run.shown if ci_run is not None else "missing"
        errors.append(f"🌊 CI has not passed for tree {tree[:12]} ({status})")

    draft_run = select_run(
        runs = [
            run
            for run in hub.workflow_runs_for_commit(head)
            if Path(run.path).name == DRAFT_WORKFLOW
        ]
    )
    if draft_run is None or not draft_run.passed:
        status = draft_run.shown if draft_run is not None else "missing"
        errors.append(f"🌊 Draft has not passed on {head} ({status})")

    shell.git("fetch", "--quiet", "origin", "main", cwd=checkout)
    current_main = shell.git("rev-parse", "origin/main", cwd=checkout)
    if current_main != head:
        errors.append(f"origin/main drifted from {head} to {current_main}")

    return errors


def run_preflight(
    *,
    checkout       : Path,
    head           : str,
    hub            : ReleaseHub,
    journal        : Journal,
    milestone      : Milestone,
    open_items     : Collection[MilestoneItem],
    shell          : ReleaseShell,
    successor      : str,
    tree           : str,
    adopted_assets : Collection[str]      = (),
    defer_open     : bool                 = False,
    drop_assets    : Collection[str]      = (),
    layout         : OciLayout | None     = None,
    licensing      : Licensing | None     = None,
    packed_records : PackedRecords | None = None,
    packs_dir      : Path | None          = None,
    snapshot       : SnapshotManifest | None = None,
    waivers        : Mapping[str, Waiver]    = ()
) -> PreflightReport:
    """
    Executes all preflight checks against `head` and `milestone`, returning
    a structured `PreflightReport` with actionable remedies.
    """
    version = milestone.version
    terms   = licensing or Licensing.shipped()
    conditions: list[Condition] = []

    releases  = hub.releases_for(version)
    published = [release for release in releases if release.published]
    drafts    = [release for release in releases if release.draft]

    if published:
        return PreflightReport(
            conditions = (
                Condition(
                    code  = "release",
                    found = f"{version} is already published ({published[0].html_url})",
                    remedy   = "Continue with rollover.",
                    standing = Standing.READY
                ),
            ),
            head              = head,
            milestone         = milestone,
            published_release = published[0],
            tree              = tree,
            version           = version
        )

    # Check single draft uniqueness.
    if len(drafts) != 1:
        draft = None
        conditions.append(
            Condition(
                code  = "draft",
                found = (
                    f"no draft release carries {version}"
                    if not drafts
                    else f"{len(drafts)} draft releases carry {version}"
                ),
                remedy = (
                    "Run gh workflow run draft.yml --ref main or remove "
                    "duplicate drafts."
                ),
                standing = Standing.REFUSED
            )
        )
    else:
        draft = drafts[0]
        conditions.append(
            Condition(
                code     = "draft",
                found    = f"single draft release carries {version}",
                remedy   = "",
                standing = Standing.READY
            )
        )

    # Check pyproject.toml version alignment.
    declared_version = read_pyproject_version(checkout)
    if declared_version == version:
        conditions.append(
            Condition(
                code     = "version",
                found    = f"pyproject.toml declares version {version}",
                remedy   = "",
                standing = Standing.READY
            )
        )
    else:
        conditions.append(
            Condition(
                code  = "version",
                found = (
                    f"pyproject.toml declares {declared_version}, which does not "
                    f"match milestone {milestone.title} ({version})"
                ),
                remedy   = f"Align [project].version with {version} before releasing.",
                standing = Standing.REFUSED
            )
        )

    # Check checkout cleanliness and head match.
    at      = shell.git("rev-parse", "HEAD", cwd=checkout)
    changed = shell.git("status", "--porcelain", cwd=checkout)
    conditions.append(
        Condition(
            code  = "checkout",
            found = (
                f"checkout heads {at}, not {head}"
                if at != head
                else f"checkout of {head} has uncommitted changes"
                if changed
                else f"checkout heads {head} with a clean working tree"
            ),
            remedy = (
                f"Run from a clean checkout of {head}, such as "
                "git switch --detach origin/main."
            ),
            standing = Standing.of(at != head or bool(changed))
        )
    )

    # Check snapshot manifest and OCI layout blobs.
    if snapshot is None:
        conditions.append(
            Condition(
                code     = "snapshot",
                found    = f"{head} carries no data.toml",
                remedy   = "Run mise run data:pack and merge data.toml to main.",
                standing = Standing.REFUSED
            )
        )
    else:
        missing = snapshot.problems(layout or OciLayout())
        conditions.append(
            Condition(
                code  = "snapshot",
                found = (
                    f"local OCI layout lacks {', '.join(missing)} pinned by "
                    "data.toml"
                    if missing
                    else f"data.toml at {head} pins {len(snapshot.layers)} "
                    "verified layers"
                ),
                remedy   = "Run mise run data:pack on the checkout holding data/.",
                standing = Standing.of(missing)
            )
        )

        if packed_records is not None:
            resolved  = packed_records() if callable(packed_records) else packed_records
            unmatched = snapshot.unmatched(packs_dir or Store().packs, resolved)
            conditions.append(
                Condition(
                    code  = "data",
                    found = (
                        f"data/ differs from data.toml in {', '.join(unmatched)}"
                        if unmatched
                        else "data/ matches all tars and NOTICE.md pinned by "
                        "data.toml"
                    ),
                    remedy = "Run mise run data:pack from the checkout matching main.",
                    standing = Standing.of(unmatched)
                )
            )

    # Check licensing and draft assets (fail closed on unrecognized assets).
    unlisted_site = terms.refused(Release.site)
    conditions.append(
        Condition(
            code  = "licenses",
            found = (
                f"{Release.site} holds {', '.join(unlisted_site)} without listed terms"
                if unlisted_site
                else f"{Licensing.file} covers every source in {Release.site}"
            ),
            remedy   = f"Add established terms in {Licensing.file}.",
            standing = Standing.of(unlisted_site)
        )
    )

    media_assets        : tuple[str, ...] = ()
    unrecognized_assets : tuple[str, ...] = ()
    if draft is not None:
        media_assets, unrecognized_assets = classify_draft_assets(
            adopted_assets = adopted_assets,
            draft          = draft,
            drop_assets    = drop_assets,
            licensing      = terms
        )
        conditions.append(
            Condition(
                code  = "draft-assets",
                found = (
                    f"draft {version} holds unrecognized assets: "
                    f"{', '.join(unrecognized_assets)}"
                    if unrecognized_assets
                    else f"all assets on draft {version} are recognized and licensed"
                ),
                remedy =
                    "Adopt each asset in licenses.toml or pass --drop-asset <name>.",
                standing = Standing.of(unrecognized_assets)
            )
        )

    # Check tree-matched CI, Draft, and Pages workflow runs.
    ci_run = select_run(hub.workflow_runs_for_tree(CI_WORKFLOW, tree=tree))
    if ci_run is None:
        ci_standing = Standing.REFUSED
        ci_found    = f"no 🌊 CI run matches tree {tree[:12]}"
    elif ci_run.passed:
        ci_standing = Standing.READY
        ci_found    = f"🌊 CI run {ci_run.id} passed for tree {tree[:12]}"
    elif ci_run.finished:
        ci_standing = Standing.REFUSED
        ci_found    = f"🌊 CI run {ci_run.id} {ci_run.shown} for tree {tree[:12]}"
    else:
        ci_standing = Standing.WAITING
        ci_found    = f"🌊 CI run {ci_run.id} is in progress for tree {tree[:12]}"
    conditions.append(
        Condition(
            code     = "ci",
            found    = ci_found,
            remedy   = f"Run gh workflow run {CI_WORKFLOW} --ref main and let it pass.",
            standing = ci_standing
        )
    )

    commit_runs = hub.workflow_runs_for_commit(head)
    draft_run   = select_run(
        runs = [run for run in commit_runs if Path(run.path).name == DRAFT_WORKFLOW]
    )
    pages_run = _newest_run(PAGES_WORKFLOW, commit_runs)

    if draft_run is None:
        conditions.append(
            Condition(
                code     = "draft-workflow",
                found    = f"🌊 Draft has not run on {head}",
                remedy   = f"Run gh workflow run {DRAFT_WORKFLOW} --ref main.",
                standing = Standing.REFUSED
            )
        )
    else:
        conditions.append(
            Condition(
                code     = "draft-workflow",
                found    = f"🌊 Draft {draft_run.shown} on {head}",
                remedy   = f"Rerun gh run rerun {draft_run.id} or fix on main.",
                standing = (
                    Standing.READY if draft_run.passed
                    else Standing.REFUSED if draft_run.finished
                    else Standing.WAITING
                )
            )
        )

    pages_build_done = _pages_build_completed(hub, pages_run)
    if pages_run is None:
        conditions.append(
            Condition(
                code     = "pages",
                found    = f"🌊 Pages has not run on {head}",
                remedy   = f"Run gh workflow run {PAGES_WORKFLOW} --ref main.",
                standing = Standing.REFUSED
            )
        )
    elif pages_build_done:
        conditions.append(
            Condition(
                code  = "pages",
                found = (
                    f"🌊 Pages run {pages_run.id} build job completed "
                    "with site artifact"
                ),
                remedy   = "",
                standing = Standing.READY
            )
        )
    elif pages_run.failed:
        conditions.append(
            Condition(
                code     = "pages",
                found    = f"🌊 Pages run {pages_run.id} failed on {head}",
                remedy   = f"Rerun gh run rerun {pages_run.id} or fix on main.",
                standing = Standing.REFUSED
            )
        )
    elif pages_run.finished:
        conditions.append(
            Condition(
                code  = "pages",
                found = (
                    f"🌊 Pages run {pages_run.id} holds no "
                    f"{PAGES_ARTIFACT} artifact"
                ),
                remedy   = f"Run gh workflow run {PAGES_WORKFLOW} --ref main.",
                standing = Standing.REFUSED
            )
        )
    else:
        conditions.append(
            Condition(
                code  = "pages",
                found = (
                    f"🌊 Pages run {pages_run.id} build job is in progress "
                    f"on {head}"
                ),
                remedy = "Wait for the build job to finish or rerun without --no-wait.",
                standing = Standing.WAITING
            )
        )

    # The bump issue stays open until rollover, so it is not open milestone work.
    try:
        bump = bump_issue(open_items, successor)
    except UnnamedBump as error:
        bump = None
        conditions.append(
            Condition(
                code     = "bump",
                found    = str(error),
                remedy   = "Title one open issue that way, then rerun.",
                standing = Standing.REFUSED
            )
        )
    else:
        conditions.append(
            Condition(
                code  = "bump",
                found = (
                    f"#{bump.number} takes the version bump after publishing"
                    if bump
                    else "no open issue takes the version bump, so publishing files "
                    f"one unless milestone {successor} holds it closed"
                ),
                remedy   = "",
                standing = Standing.READY
            )
        )

    if not published:
        taken = taken_successor(
            checkout  = checkout,
            hub       = hub,
            shell     = shell,
            successor = successor
        )
        conditions.append(
            Condition(
                code     = "next",
                found    = taken or f"--next {successor} has no release and no tag",
                remedy   = "Rerun with --next naming a version not yet released.",
                standing = Standing.of(taken)
            )
        )

    # Check carry-forward journal and open milestone item dispositions.
    dispositions = build_dispositions(
        defer_open = defer_open,
        journal    = journal,
        milestone  = milestone,
        open_items = [item for item in open_items if item != bump],
        waivers    = waivers
    )
    unresolved = [disp for disp in dispositions if disp.status == "unresolved"]
    if unresolved:
        conditions.append(
            Condition(
                code  = "dispositions",
                found = (
                    f"{len(unresolved)} unresolved carry-forward or open "
                    "milestone items: "
                    f"{', '.join(disp.id for disp in unresolved)}"
                ),
                remedy = (
                    "Resolve each item, pass --defer-open for open milestone items, "
                    "or pass --waive <id> --reason <text>."
                ),
                standing = Standing.REFUSED
            )
        )
    else:
        conditions.append(
            Condition(
                code  = "dispositions",
                found = (
                    f"{len(dispositions)} carry-forward/open items settled"
                    if dispositions
                    else "no unresolved carry-forward or open milestone items"
                ),
                remedy   = "",
                standing = Standing.READY
            )
        )

    return PreflightReport(
        ci_run              = ci_run,
        conditions          = tuple(conditions),
        dispositions        = dispositions,
        draft               = draft,
        draft_run           = draft_run,
        head                = head,
        media_assets        = media_assets,
        milestone           = milestone,
        pages_build_done    = pages_build_done,
        pages_run           = pages_run,
        tree                = tree,
        unrecognized_assets = unrecognized_assets,
        version             = version
    )
