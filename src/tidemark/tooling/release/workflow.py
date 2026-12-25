"""
Runs the resumable, head-pinned release state machine advancing cleanly
through `INIT -> PREFLIGHT -> STAGE -> PROVE -> REVIEW -> ATTACH -> PUBLISH
-> ROLLOVER -> DONE`, overlapping independent stages (`prove_apart()`, GHCR
snapshot push, and `🌊 Pages` `build` completion), enforcing the `REVIEW`
and `PUBLISH` checkpoints, and returning deterministic exit codes.
"""

from collections.abc    import Callable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from datetime           import UTC, datetime
from functools          import partial
from packaging.version  import Version
from pathlib            import Path
from pydantic           import BaseModel, InstanceOf
from shlex              import join
from subprocess         import CalledProcessError
from typing             import Any, Protocol, runtime_checkable

from tidemark.site.citations.licenses    import Licensing
from tidemark.sources.storage.exceptions import Unseeded
from tidemark.sources.storage.oci        import DataPins, OciLayout, SnapshotManifest
from tidemark.sources.storage.releases   import Milestone, Packed, Tar
from tidemark.sources.storage.store      import Store
from tidemark.tooling.release.attach     import (
    AttachmentError, PRIVATE_VERSION, WaitingError, attach_release_assets,
    push_snapshot, stage_release, verify_archive, verify_snapshot, wait_for_pages_site,
    wait_for_workflows
)
from tidemark.tooling.release.hub        import (
    DefaultShell, DraftRelease, GitHubHub, MilestoneItem, ReleaseHub, ReleaseShell,
    described
)
from tidemark.tooling.release.milestones import (
    Description, MainNumbering, Tidings, next_milestone_title, release_bytes,
    rollover_milestones
)
from tidemark.tooling.release.preflight  import (
    PreflightReport, UnnamedBump, bump_issue, run_preflight, tagged_commit,
    verify_pre_publish
)
from tidemark.tooling.release.state      import (
    Approval, ExitCode, Journal, ReleaseManifest, ReleaseState, RolloverState,
    SealedManifestError, Stage
)
from tidemark.tooling.release.verify     import (
    CoveredTree, ProofRecord, ProveResult, StagedParts, prove, prove_apart
)


class ReleaseOptions(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    CLI and programmatic options controlling one `mise release` invocation.
    """

    adopted_assets: tuple[str, ...] = ()
    """
    Draft asset names explicitly adopted into the release manifest.
    """

    allow_private: bool = False
    """
    Permit authenticated registry verification for 2.0.0 on this run.
    """

    approve_notes: bool = False
    """
    Non-interactively approves the `REVIEW` checkpoint for release notes and
    waivers.
    """

    closing: Path | None = None
    """
    Optional custom file holding the released milestone's closing description.
    """

    defer_open: bool = False
    """
    Defers open milestone issues and pull requests to the successor milestone.
    """

    drop_assets: tuple[str, ...] = ()
    """
    Unrecognized draft asset names approved for removal.
    """

    dry_run: bool = False
    """
    Rehearses preflight, staging, and proof without mutating GitHub, GHCR, or
    git, writing only its proof and staging files under `.cache/release/`,
    exiting `75` when ready to proceed or `10` when blocked.
    """

    no_wait: bool = False
    """
    Exits `75` immediately instead of polling when CI or `🌊 Pages` `build` is
    still in progress.
    """

    opening: Path | None = None
    """
    Optional custom file holding the next milestone's opening description.
    """

    publish: bool = False
    """
    Explicitly crosses the irreversible `PUBLISH` checkpoint non-interactively
    (`--yes` alone never publishes).
    """

    successor: InstanceOf[Version] | None = None
    """
    Optional explicit successor milestone version (`--next`).
    """

    waivers: tuple[tuple[str, str], ...] = ()
    """
    `(id, reason)` pairs from `--waive <id> --reason <text>`.
    """

    yes: bool = False
    """
    Accepts non-publish prompts automatically, while never crossing `PUBLISH`
    without `--publish` or interactive confirmation.
    """


@runtime_checkable
class Prompt(Protocol):
    """
    Interactive confirmation callback replaced by a scripted callable in
    tests.
    """

    def __call__(self, question: str, *, default: bool) -> bool:
        """
        Asks `question` offering `default`.
        """


class ReleaseResult(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Structured return value from `ReleaseWorkflow.run()`.
    """

    exit_code: ExitCode
    """
    Deterministic exit status (`0`, `1`, `2`, `10`, `11`, `12`, or `75`).
    """

    stage: Stage | None
    """
    Stage reached when execution ended or paused, or `None` where a failure
    ended the run.
    """

    messages: tuple[str, ...] = ()
    """
    Human-readable status and diagnostic lines produced during the run.
    """

    state: ReleaseState | None = None
    """
    Persisted `ReleaseState`, if initialized.
    """


class ReleaseWorkflow(BaseModel, extra="forbid", frozen=True):
    """
    Coordinates the resumable, head-pinned release state machine over
    injected `hub`, `shell`, `layout`, and storage paths.
    """

    checkout       : Path
    options        : ReleaseOptions
    ask_next       : Callable[[str, str], str] | None = None
    cache_root     : Path | None            = None
    hub            : InstanceOf[ReleaseHub] = GitHubHub()
    journal_path   : Path | None            = None
    layout         : OciLayout | None       = None
    licensing      : Licensing | None       = None
    media_files    : tuple[Path, ...]       = ()
    now_factory    : Callable[[], datetime] | None = None
    packed_records : Mapping[Tar, Packed] | None   = None
    packs_dir      : Path | None               = None
    prompt         : InstanceOf[Prompt] | None = None
    prover         : Callable[..., tuple[list[Any], list[str], list[str]]] | None = None
    puller         : Any         = None
    release_yml    : Path | None = None
    replay_runner  : Callable[..., Any] | None = None
    shell          : InstanceOf[ReleaseShell]  = DefaultShell()
    snapshot       : SnapshotManifest | None   = None

    def _advance(self, messages: list[str]) -> ReleaseResult:
        """
        Walks the stages from `INIT` to `DONE`, adding each line it reports
        to `messages`.

        Returns:
            The result at the stage where the run finished or paused.
        """
        opened = self.hub.open_milestones()
        if unfinished := self._close_out({milestone.version for milestone in opened}):
            return unfinished
        released = Milestone.earliest(opened)
        if released is None:
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = ("No open milestone found to release.",),
                stage     = Stage.INIT
            )

        try:
            successor = next_milestone_title(released, self.options.successor)
        except ValueError as error:
            return ReleaseResult(
                exit_code = ExitCode.USAGE,
                messages  = (str(error),),
                stage     = Stage.INIT
            )

        version = released.version
        if self.options.allow_private and version != PRIVATE_VERSION:
            return ReleaseResult(
                exit_code = ExitCode.USAGE,
                messages  = (f"--allow-private applies only to {PRIVATE_VERSION}",),
                stage     = Stage.INIT
            )
        head, tree = self._fetch_head_and_tree()
        stage_dir  = ReleaseState.directory(version, root=self.cache_root)
        state_path = stage_dir / "state.json"
        prior      = ReleaseState.read(state_path)
        if prior and (kept := prior.rollover.next_milestone):
            if self.options.successor is None:
                successor = kept
            elif successor != kept and prior.stage.reached(Stage.ROLLOVER):
                return ReleaseResult(
                    exit_code = ExitCode.USAGE,
                    messages  = (
                        f"--next {successor} differs from {kept}, the successor "
                        f"{version} was published with. Rerun without --next.",
                    ),
                    stage = prior.stage,
                    state = prior
                )
        if prior and prior.private_snapshot and not (
            prior.published or self.options.allow_private
        ):
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = (f"Resume private release {version} with --allow-private",),
                stage     = prior.stage,
                state     = prior
            )

        if (
            self.options.successor     is None
            and self.ask_next      is not None
            and not (prior and prior.rollover.next_milestone)
        ):
            line  = released.line
            patch = f"{line.major}.{line.minor}.{line.micro + 1}"
            try:
                successor = next_milestone_title(
                    released,
                    Version(
                        patch
                        if self.options.yes
                        else self.ask_next(f"Version after {version}", patch)
                    )
                )
            except ValueError as error:
                return ReleaseResult(
                    exit_code = ExitCode.USAGE,
                    messages  = (str(error),),
                    stage     = Stage.INIT
                )

        # Pin head at INIT; fail with ExitCode.DRIFTED (12) if origin/main moved
        if (
            prior          is not None
            and prior.head     != head
            and not prior.published
            and all(entry.draft for entry in self.hub.releases_for(version))
        ):
            return ReleaseResult(
                exit_code = ExitCode.DRIFTED,
                messages  = (
                    f"origin/main drifted from pinned {prior.head} to {head} "
                    f"for release {version}, which is not published. Move "
                    f"{stage_dir} aside, then rerun to pin the new head. Copy back "
                    "closing.md and opening.md to keep edits to them.",
                ),
                stage = prior.stage,
                state = prior
            )

        now   = self._now()
        state = prior or ReleaseState(
            head       = head,
            stage      = Stage.INIT,
            tree       = tree,
            updated_at = now,
            version    = version
        )
        if self.options.allow_private and not state.published:
            state = state.model_copy(update={"private_snapshot": True})
            messages.append(
                "The GHCR data package is private. An organization administrator "
                "must change its visibility to Public."
            )
        state = state.model_copy(
            update = {
                "rollover": state.rollover.model_copy(
                    update = {"next_milestone": successor}
                )
            }
        )
        state = state.with_waivers(self.options.waivers, now=now)
        if self.options.defer_open and not state.defer_open:
            state = state.model_copy(update={"defer_open": True, "updated_at": now})
        if self.options.drop_assets:
            merged_drops = tuple(
                sorted(set(state.dropped_assets).union(self.options.drop_assets))
            )
            state = state.model_copy(
                update = {"dropped_assets": merged_drops, "updated_at": now}
            )
        if self.options.adopted_assets:
            merged_adopted = tuple(
                sorted(set(state.adopted_assets).union(self.options.adopted_assets))
            )
            state = state.model_copy(
                update = {"adopted_assets": merged_adopted, "updated_at": now}
            )
        if not self.options.dry_run:
            state.write(state_path)

        # Prepare milestone notes (closing & opening)
        open_items = self.hub.open_items()
        merged     = self.hub.merged_milestone_items(released.number)
        tidings    = Tidings.read(
            self.release_yml or self.checkout / ".github" / "release.yml"
        )
        closing_path = self.options.closing or stage_dir / "closing.md"
        opening_path = self.options.opening or stage_dir / "opening.md"
        if not (self.options.dry_run or self.options.opening):
            Description.retitle(opening_path, successor)
        closing_drafted = Description.drafted(
            closing_path,
            tidings.written([item for item in merged if item.merged], released.title)
        )
        opening_drafted = Description.drafted(
            opening_path,
            tidings.written([item for item in open_items if item.issue], successor)
        )
        closing_desc = Description.read(
            closing_path,
            None if closing_drafted else len(
                tidings.told([item for item in merged if item.merged])
            )
        )
        opening_desc = Description.read(
            opening_path,
            None if opening_drafted else len(
                tidings.told([item for item in open_items if item.issue])
            )
        )
        if self.options.dry_run:
            for path, drafted in (
                (closing_path, closing_drafted),
                (opening_path, opening_drafted)
            ):
                if drafted:
                    path.unlink()

        # PREFLIGHT
        layout    = self.layout or OciLayout()
        licensing = self.licensing or Licensing.shipped()
        try:
            snapshot = self.snapshot or SnapshotManifest.at(state.head, layout=layout)
            pins     = DataPins.at(state.head)
        except (Unseeded, ValueError, OSError) as error:
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = (str(error),),
                stage     = Stage.PREFLIGHT
            )
        packs_dir      = self.packs_dir or Store().packs
        packed_records = (
            self.packed_records
            if self.packed_records is not None
            else _live_packed_records
        )

        report: PreflightReport = run_preflight(
            adopted_assets = state.adopted_assets,
            checkout       = self.checkout,
            defer_open     = state.defer_open,
            drop_assets    = state.dropped_assets,
            head           = state.head,
            hub            = self.hub,
            journal        = Journal.read(self.journal_path),
            layout         = layout,
            licensing      = licensing,
            milestone      = released,
            open_items     = open_items,
            packed_records = packed_records,
            packs_dir      = packs_dir,
            shell          = self.shell,
            snapshot       = snapshot,
            successor      = successor,
            tree           = state.tree,
            waivers        = state.waived_by_id
        )
        messages.extend(cond.shown for cond in report.conditions)

        # If release is already published, resume ROLLOVER
        if report.published_release is not None or state.published:
            if self.options.dry_run:
                if refused := self._mistagged(state, state_path):
                    return ReleaseResult(
                        exit_code = ExitCode.BLOCKED,
                        messages  = (*messages, *refused),
                        stage     = Stage.PUBLISH,
                        state     = state
                    )
                state = state.advance(
                    Stage.ROLLOVER,
                    now       = self._now(),
                    published = True
                )
                return ReleaseResult(
                    exit_code = ExitCode.WAITING,
                    messages  = (
                        *messages,
                        *self._rollover_writes(
                            open_items = open_items,
                            opened     = opened,
                            released   = released,
                            rollover   = state.rollover,
                            successor  = successor
                        ),
                        f"{version} dry-run: rollover pending"
                    ),
                    stage = Stage.ROLLOVER,
                    state = state
                )
            state = state.advance(state.stage, now=self._now(), published=True)
            state.write(state_path)
            return self._finish(
                closing    = closing_desc,
                listed     = report.published_release,
                messages   = messages,
                opening    = opening_desc,
                released   = released,
                snapshot   = snapshot,
                state      = state,
                state_path = state_path,
                successor  = successor
            )

        unheld = verify_archive(
            allow_private = self.options.allow_private,
            layout        = layout,
            pins          = pins,
            puller        = self.puller
        )
        messages.extend(unheld)
        if report.blocked or unheld:
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.PREFLIGHT,
                state     = state
            )

        if report.waiting and self.options.no_wait:
            return ReleaseResult(
                exit_code = ExitCode.WAITING,
                messages  = tuple(messages),
                stage     = Stage.PREFLIGHT,
                state     = state
            )

        assert snapshot is not None
        assert report.draft is not None

        if not state.stage.reached(Stage.PREFLIGHT):
            state = state.advance(Stage.PREFLIGHT, now=self._now())
            if not self.options.dry_run:
                state.write(state_path)

        sealed = ReleaseManifest.read(stage_dir / "manifest.json")
        if (
            sealed is not None
            and (sealed.head, sealed.snapshot_digest) != (state.head, snapshot.digest)
        ):
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = (
                    *messages,
                    f"{stage_dir} holds a manifest sealed for {sealed.head}, not "
                    f"{state.head}. Move {stage_dir} aside, then rerun."
                ),
                stage = Stage.STAGE,
                state = state
            )

        # Overlap prove_apart(), GHCR snapshot push, and 🌊 Pages build retrieval
        staging_dir = stage_dir / "staging"
        proof_path  = stage_dir / "proof.json"
        staged_path = stage_dir.parent / "staged.json"
        covered     = CoveredTree.read(
            checkout        = self.checkout,
            snapshot_digest = snapshot.digest,
            tree            = state.tree
        )
        cached_proof = ProofRecord.read(proof_path)
        needs_prove  = (
            cached_proof is None or bool(covered.differing(cached_proof.covered))
        )
        staged_parts = StagedParts.read(staged_path) if needs_prove else StagedParts()

        try:
            with ThreadPoolExecutor(max_workers=4) as pool:
                workflows_future = pool.submit(
                    wait_for_workflows,
                    head    = state.head,
                    hub     = self.hub,
                    no_wait = self.options.no_wait,
                    tree    = state.tree
                )
                site_future = pool.submit(
                    wait_for_pages_site,
                    head    = state.head,
                    hub     = self.hub,
                    no_wait = self.options.no_wait,
                    staging = staging_dir
                )
                push_future = None
                if not self.options.dry_run and not state.pushed_snapshot:
                    push_future = pool.submit(
                        push_snapshot,
                        allow_private = self.options.allow_private,
                        layout        = layout,
                        puller        = self.puller,
                        shell         = self.shell,
                        snapshot      = snapshot,
                        version       = version
                    )
                prove_future = (
                    pool.submit(
                        self.prover or prove_apart,
                        self.checkout,
                        checked_keys = staged_parts.parts,
                        shell        = self.shell
                    )
                    if needs_prove
                    else None
                )
                workflows_future.result()
                pages_run_id, site_tar = site_future.result()
                if push_future is not None:
                    push_future.result()
                in_process_result = (
                    prove_future.result() if prove_future is not None else None
                )
            manifest, _ = stage_release(
                checkout    = self.checkout,
                draft       = report.draft,
                draft_media = report.media_assets,
                head        = state.head,
                hub         = self.hub,
                layout      = layout,
                media_files = self.media_files,
                now         = self._now(),
                packs_dir   = packs_dir,
                seal        = not self.options.dry_run,
                site_tar    = site_tar,
                snapshot    = snapshot,
                stage_dir   = stage_dir,
                tree        = state.tree,
                version     = version
            )
        except WaitingError as waiting:
            messages.append(str(waiting))
            return ReleaseResult(
                exit_code = ExitCode.WAITING,
                messages  = tuple(messages),
                stage     = Stage.STAGE,
                state     = state
            )
        except (
            AttachmentError, CalledProcessError, OSError,
            RuntimeError, SealedManifestError, Unseeded
        ) as error:
            messages.append(described(error))
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.STAGE,
                state     = state
            )
        state = state.advance(
            Stage.STAGE,
            now             = self._now(),
            pushed_snapshot = state.pushed_snapshot or not self.options.dry_run,
            site_run_id     = pages_run_id
        )
        if not self.options.dry_run:
            state.write(state_path)

        # PROVE (manifest audit + overlapped in-process result + replay --from)
        try:
            proof_result: ProveResult = prove(
                checkout          = self.checkout,
                in_process_result = in_process_result,
                layout            = layout,
                licensing         = licensing,
                manifest          = manifest,
                now               = self._now(),
                proof_path        = proof_path,
                prover            = self.prover,
                replay_runner     = self.replay_runner,
                shell             = self.shell,
                snapshot          = snapshot,
                staged_path       = staged_path,
                staging           = staging_dir
            )
        except (OSError, RuntimeError) as error:
            messages.append(described(error))
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.PROVE,
                state     = state
            )
        messages.extend(
            "\n".join(
                (
                    f"{check.command} passed within numerical limits:"
                    if check.passed
                    else f"{check.command} failed with these differences:"
                    if check.verification
                    else f"{check.command} failed:",
                    *check.lines
                )
            )
            for check in proof_result.checks
            if not check.passed
            or (check.verification and check.verification.verdict != "exact")
        )
        if not proof_result.passed:
            messages.extend(proof_result.errors)
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.PROVE,
                state     = state
            )

        state = state.advance(Stage.PROVE, now=self._now())
        if not self.options.dry_run:
            state.write(state_path)

        if self.options.dry_run:
            messages.extend(
                [
                    *(
                        ()
                        if state.pushed_snapshot
                        else ("would push the data snapshot to GHCR",)
                    ),
                    *(
                        f"would delete {name} from the {version} draft"
                        for name in state.dropped_assets
                        if name in report.draft.by_name
                    ),
                    *(
                        f"would upload {asset.name} to the {version} draft"
                        for asset in manifest.assets
                        if not (
                            (carried := report.draft.by_name.get(asset.name))
                            and carried.holds(asset.sha256)
                        )
                    ),
                    f"would publish release {version} and its tag at {state.head}",
                    *self._rollover_writes(
                        open_items = open_items,
                        opened     = opened,
                        released   = released,
                        rollover   = state.rollover,
                        successor  = successor
                    )
                ]
            )
            messages.append(f"{version} dry-run passed; no changes sent.")
            return ReleaseResult(
                exit_code = ExitCode.WAITING,
                messages  = tuple(messages),
                stage     = Stage.PROVE,
                state     = state
            )

        # REVIEW checkpoint: notes lint + approval + dispositions
        note_conditions = (closing_desc.condition, opening_desc.condition)
        messages.extend(cond.shown for cond in note_conditions)
        if any(cond.refused for cond in note_conditions):
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.REVIEW,
                state     = state
            )

        approval = Approval.of(
            closing_desc.text,
            opening_desc.text,
            report.dispositions
        )
        if state.approval != approval:
            if not self._ask_notes(shown=messages, version=version) or (
                closing_desc.rewritten or opening_desc.rewritten
            ):
                state = state.advance(
                    Stage.REVIEW,
                    announced = state.announced or report.draft.announced,
                    now       = self._now()
                )
                state.write(state_path)
                messages.append(
                    f"REVIEW checkpoint: review {closing_path} and {opening_path}, "
                    "then rerun with --approve-notes."
                )
                return ReleaseResult(
                    exit_code = ExitCode.CHECKPOINT,
                    messages  = tuple(messages),
                    stage     = Stage.REVIEW,
                    state     = state
                )
            state = state.advance(
                Stage.REVIEW,
                announced = state.announced or report.draft.announced,
                approval  = approval,
                now       = self._now()
            )
            state.write(state_path)

        # Verify head has not drifted before ATTACH
        live_head, _ = self._fetch_head_and_tree()
        if live_head != state.head:
            return ReleaseResult(
                exit_code = ExitCode.DRIFTED,
                messages  = (
                    *messages,
                    f"origin/main drifted from {state.head} to {live_head} "
                    "before attach."
                ),
                stage = Stage.ATTACH,
                state = state
            )

        # ATTACH
        try:
            deleted, uploaded = attach_release_assets(
                adopted_assets = state.adopted_assets,
                draft          = report.draft,
                drop_assets    = state.dropped_assets,
                hub            = self.hub,
                licensing      = licensing,
                manifest       = manifest,
                staging        = staging_dir
            )
        except AttachmentError as error:
            messages.append(str(error))
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.ATTACH,
                state     = state
            )

        if deleted:
            messages.append(f"deleted {', '.join(deleted)} from {version}")
        if uploaded:
            messages.append(f"attached {', '.join(uploaded)} to {version}")
        state = state.advance(Stage.ATTACH, now=self._now())
        state.write(state_path)

        # PUBLISH checkpoint (TOCTOU re-check + explicit confirmation or --publish)
        recheck = partial(
            verify_pre_publish,
            checkout        = self.checkout,
            draft           = report.draft,
            head            = state.head,
            hub             = self.hub,
            manifest_assets = {asset.name: asset.sha256 for asset in manifest.assets},
            milestone       = released,
            shell           = self.shell,
            successor       = successor,
            tree            = state.tree
        )
        pre_publish_errors = recheck()
        if state.announced and (edited := report.draft.edited_since(state.announced)):
            pre_publish_errors.append(
                f"draft {version} changed since a run last stopped for review: "
                f"{', '.join(edited)}. Review it, then rerun with --publish."
            )
        state = state.model_copy(update={"announced": report.draft.announced})
        state.write(state_path)
        if pre_publish_errors:
            drifted = any("drifted" in err for err in pre_publish_errors)
            messages.extend(pre_publish_errors)
            return ReleaseResult(
                exit_code = ExitCode.DRIFTED if drifted else ExitCode.BLOCKED,
                messages  = tuple(messages),
                stage     = Stage.PUBLISH,
                state     = state
            )

        if not self._ask_publish(head=state.head, shown=messages, version=version):
            state = state.advance(Stage.PUBLISH, now=self._now())
            state.write(state_path)
            messages.append(
                f"PUBLISH checkpoint: rerun with --publish (or confirm interactively) "
                f"to lock immutable release {version} at {state.head}."
            )
            return ReleaseResult(
                exit_code = ExitCode.CHECKPOINT,
                messages  = tuple(messages),
                stage     = Stage.PUBLISH,
                state     = state
            )

        late = [
            *recheck(),
            *(
                f"{desc.path} changed while this run waited. Rerun to review it."
                for desc in (closing_desc, opening_desc)
                if desc.rewritten
            )
        ]
        if late:
            return ReleaseResult(
                exit_code = (
                    ExitCode.DRIFTED
                    if any("drifted" in error for error in late)
                    else ExitCode.BLOCKED
                ),
                messages = (*messages, *late),
                stage    = Stage.PUBLISH,
                state    = state
            )

        try:
            verify_snapshot(
                allow_private = self.options.allow_private,
                layout        = layout,
                puller        = self.puller,
                snapshot      = snapshot,
                version       = version
            )
        except (AttachmentError, OSError, Unseeded) as error:
            state = state.model_copy(update={"pushed_snapshot": False})
            state.write(state_path)
            return ReleaseResult(
                exit_code = ExitCode.BLOCKED,
                messages  = (*messages, f"{error}. Rerun to push the snapshot again."),
                stage     = Stage.PUBLISH,
                state     = state
            )

        try:
            published_url = self.hub.publish_release(version, state.head)
        except Exception:
            # `gh` can exit nonzero after GitHub has published the draft
            try:
                releases = self.hub.releases_for(version)
            except CalledProcessError:
                messages.append(
                    f"Whether {version} was published could not be read. If it "
                    "was, its version bump is still owed, and "
                    f"`{self._resuming(ExitCode.ERROR)}` finishes it."
                )
            else:
                if any(not entry.draft for entry in releases):
                    state.advance(
                        Stage.PUBLISH,
                        now       = self._now(),
                        published = True,
                        verified_attestation = False
                    ).write(state_path)
            raise
        state = state.advance(
            Stage.PUBLISH,
            now       = self._now(),
            published = True,
            verified_attestation = False
        )
        state.write(state_path)
        messages.append(f"published immutable release {version}: {published_url}")

        return self._finish(
            closing    = closing_desc,
            listed     = None,
            messages   = messages,
            opening    = opening_desc,
            released   = released,
            snapshot   = snapshot,
            state      = state,
            state_path = state_path,
            successor  = successor
        )

    def _ask_notes(self, *, shown: Sequence[str], version: str) -> bool:
        """
        Enforces the `REVIEW` checkpoint: requires `--approve-notes`,
        `--yes`, or interactive confirmation.
        """
        if self.options.approve_notes or self.options.yes:
            return True
        if self.prompt is not None:
            return self.prompt(
                "\n".join(
                    (*shown, f"Approve release notes and dispositions for {version}?")
                ),
                default = False
            )
        return False

    def _ask_publish(self, *, head: str, shown: Sequence[str], version: str) -> bool:
        """
        Enforces the `PUBLISH` checkpoint: requires explicit `--publish` or
        interactive confirmation. `--yes` alone NEVER publishes.
        """
        if self.options.publish:
            return True
        if self.prompt is not None and not self.options.yes:
            return self.prompt(
                "\n".join((*shown, f"Publish immutable release {version} at {head}?")),
                default = False
            )
        return False

    def _bump_writes(
        self,
        *,
        milestone  : int | None,
        open_items : Sequence[MilestoneItem],
        successor  : str,
        tag        : str
    ) -> tuple[str, ...]:
        """
        Names each write that numbers `main` for `successor` and records the
        release `tag`, leaving out an issue open or closed in `milestone`, a
        pushed branch, and an open pull request that already do so.
        """
        target = _target_version(successor)
        held   = partial(
            MainNumbering.read,
            checkout = self.checkout,
            shell    = self.shell,
            tag      = tag,
            target   = target
        )
        main = held()
        if main.recorded:
            return ()

        issue = bump_issue(
            [
                *open_items,
                *(self.hub.merged_milestone_items(milestone) if milestone else ())
            ],
            successor
        )
        branch = f"{issue.number if issue else '<issue>'}/version-bump"
        pushed = None
        if issue and self.shell.git(
            "ls-remote",
            "--heads",
            "origin",
            branch,
            cwd = self.checkout
        ):
            self.shell.git("fetch", "--quiet", "origin", branch, cwd=self.checkout)
            pushed = held(ref="FETCH_HEAD")

        bumped  = main.bumped or (pushed and pushed.bumped)
        entry   = f"the releases.json entry for {tag}"
        content = entry if bumped else f"pyproject.toml, uv.lock, and {entry}"
        return (
            *(
                ()
                if issue
                else (
                    f'would file the issue "Bump the package to `{target}` so each '
                    'merge refreshes the release draft", assigned to you',
                )
            ),
            *(
                ()
                if pushed and pushed.recorded
                else (f"would push `{branch}` with {content}",)
            ),
            *(
                ()
                if issue and self.hub.find_open_pull_request(head=branch)
                else ("would open the draft pull request that closes the issue",)
            )
        )

    def _close_out(self, open_versions: set[str]) -> ReleaseResult | None:
        """
        Finishes a published release whose milestone closed before `DONE`
        was saved, which no open milestone leads back to.

        Returns:
            The result ending this run, or `None` where no release is left
            unfinished.
        """
        root = ReleaseState.directory("*", root=self.cache_root).parent
        for path in sorted(root.glob("*/state.json")):
            state = ReleaseState.read(path)
            if (
                state          is None
                or state.stage is Stage.DONE
                or not state.published
                or state.version in open_versions
            ):
                continue
            if state.rollover.bumped_version is None:
                return ReleaseResult(
                    exit_code = ExitCode.BLOCKED,
                    messages  = (
                        f"{state.version} is published and its milestone is closed "
                        "with no version bump. Reopen the milestone, then rerun.",
                    ),
                    stage = state.stage,
                    state = state
                )
            if self.options.dry_run:
                return ReleaseResult(
                    exit_code = ExitCode.WAITING,
                    messages  = (f"{state.version} dry-run: rollover pending",),
                    stage     = state.stage,
                    state     = state
                )
            state = state.advance(
                Stage.DONE,
                now      = self._now(),
                rollover = state.rollover.model_copy(update={"milestone_closed": True})
            )
            state.write(path)
            return ReleaseResult(
                exit_code = ExitCode.OK,
                messages  = (
                    f"{state.version} rollover complete. Its milestone was already "
                    "closed, so check that it carries the approved closing notes.",
                ),
                stage = Stage.DONE,
                state = state
            )
        return None

    def _fetch_head_and_tree(self) -> tuple[str, str]:
        self.shell.git("fetch", "--quiet", "origin", "main", cwd=self.checkout)
        head = self.shell.git("rev-parse", "origin/main", cwd=self.checkout)
        return head, self.shell.git("rev-parse", f"{head}^{{tree}}", cwd=self.checkout)

    def _finish(
        self,
        *,
        closing    : Description,
        listed     : DraftRelease | None,
        messages   : list[str],
        opening    : Description,
        released   : Milestone,
        snapshot   : SnapshotManifest,
        state      : ReleaseState,
        state_path : Path,
        successor  : str
    ) -> ReleaseResult:
        """
        Carries a published release to `DONE`: reads its tag back, verifies
        its attestation, reads its publish time and size, holds its notes
        to the approved ones, then rolls its milestone over. Where `listed`
        is `None`, the release is read from GitHub once the attestation
        verifies.

        Returns:
            The result at the stage where the run finished or stopped.
        """
        version = released.version

        def _stopped(exit_code: ExitCode, stage: Stage) -> ReleaseResult:
            return ReleaseResult(
                exit_code = exit_code,
                messages  = tuple(messages),
                stage     = stage,
                state     = state
            )

        def _persist_rollover(progress: RolloverState):
            nonlocal state
            state = state.advance(
                Stage.ROLLOVER,
                now      = self._now(),
                rollover = progress
            )
            state.write(state_path)

        if refused := self._mistagged(state, state_path):
            messages.extend(refused)
            return _stopped(ExitCode.BLOCKED, Stage.PUBLISH)

        if not state.verified_attestation:
            try:
                self.hub.verify_release_attestation(version)
            except CalledProcessError as error:
                state = state.advance(
                    Stage.PUBLISH,
                    now       = self._now(),
                    published = True,
                    verified_attestation = False
                )
                state.write(state_path)
                messages.extend(_unattested(error, version))
                return _stopped(ExitCode.ERROR, Stage.PUBLISH)
            state = state.advance(
                Stage.PUBLISH,
                now       = self._now(),
                published = True,
                verified_attestation = True
            )
            state.write(state_path)

        # GitHub can still list the draft, which carries the same assets
        listed = listed or min(
            self.hub.releases_for(version),
            default = None,
            key     = lambda each: each.draft
        )
        sealed  = ReleaseManifest.read(state_path.with_name("manifest.json"))
        counted = listed or (sealed if sealed and sealed.head == state.head else None)
        if counted is None:
            messages.append(
                f"{version} is published, but GitHub lists no release for it and "
                f"{state_path.parent} holds no manifest sealed for {state.head}, so "
                "its size cannot be recorded. Rerun once GitHub lists it."
            )
            return _stopped(ExitCode.WAITING, Stage.PUBLISH)

        published_at = self._published_at(listed)
        total_bytes  = release_bytes(counted.assets, snapshot)
        sending      = Approval.of(closing.text, opening.text)
        if state.approval is None or state.approval.notes != sending.notes:
            conditions = (closing.condition, opening.condition)
            messages.extend(cond.shown for cond in conditions)
            if any(cond.refused for cond in conditions):
                return _stopped(ExitCode.BLOCKED, Stage.REVIEW)
            if not self._ask_notes(shown=messages, version=version) or (
                closing.rewritten or opening.rewritten
            ):
                messages.append(
                    f"REVIEW checkpoint: {version} is published and its notes "
                    f"are not the approved ones. Review {closing.path} and "
                    f"{opening.path}, then rerun with --approve-notes."
                )
                return _stopped(ExitCode.CHECKPOINT, Stage.REVIEW)
            state = state.model_copy(update={"approval": sending})

        state = state.advance(Stage.ROLLOVER, now=self._now(), published=True)
        state.write(state_path)
        rollover = rollover_milestones(
            checkout     = self.checkout,
            closing_text = closing.text,
            hub          = self.hub,
            on_step      = _persist_rollover,
            opening_text = opening.text,
            pages_run_id = state.site_run_id,
            published_at = published_at,
            released     = released,
            rollover     = state.rollover,
            shell        = self.shell,
            successor    = successor,
            total_bytes  = total_bytes
        )
        state = state.advance(Stage.DONE, now=self._now(), rollover=rollover)
        state.write(state_path)
        bump_detail = (
            f"PR {rollover.bumped_pr_url}"
            if rollover.bumped_pr_url
            else rollover.bumped_version
        )
        messages.extend(
            (
                f"rolled over milestone {released.title} -> {successor} "
                f"(bumped to {rollover.bumped_version}; {bump_detail})",
                f"{version} rollover complete"
            )
        )
        return _stopped(ExitCode.OK, Stage.DONE)

    def _mistagged(self, state: ReleaseState, state_path: Path) -> tuple[str, ...]:
        """
        Reads the tag of the published release back from `origin` and holds
        it to the commit `state` pins.

        Returns:
            The lines refusing the rollover, or none where the tag names that
            commit.
        """
        version = state.version
        tagged  = tagged_commit(self.checkout, self.shell, version)
        if tagged == state.head:
            return ()

        found   = f"on {tagged}" if tagged else "missing from origin"
        refusal = (
            f"{version} is published and its tag is {found}, while this run is "
            f"pinned to {state.head}. Nothing was rolled over. Rerun from the "
            f"checkout that published {version}, whose "
            f".cache/release/{version}/state.json pins the commit it published."
        )
        if not (tagged and state_path.is_file()):
            return (refusal,)

        return (
            refusal,
            f"Where no checkout still holds that file, confirm that {tagged} is "
            f"the commit released, set `head` in {state_path} to it, then rerun."
        )

    def _now(self) -> datetime:
        return self.now_factory() if self.now_factory is not None else datetime.now(UTC)

    def _owed(self, exit_code: ExitCode) -> tuple[str, ...]:
        """
        Words what a run ending in `exit_code` still owes on each release
        its saved state records as published and unfinished.

        Returns:
            One line per such release, or none where the run succeeded or is
            waiting.
        """
        if exit_code in (ExitCode.OK, ExitCode.WAITING):
            return ()

        releases = ReleaseState.directory("any", root=self.cache_root).parent
        return tuple(
            f"{state.version} is published, and its {self._still_owed(state)} is "
            f"still owed. Run `{self._resuming(exit_code)}` to finish it."
            for path in sorted(releases.glob("*/state.json"))
            if (state := ReleaseState.read(path))
            and state.published
            and not state.stage.reached(Stage.DONE)
        )

    def _published_at(self, release: DraftRelease | None) -> str:
        """
        Reads the instant `release` was published, taking it from the local
        clock where GitHub gives none.
        """
        if release and release.published_at:
            return release.published_at

        return (
            self._now()
                .isoformat()
                .replace("+00:00", "Z")
        )

    def _resuming(self, exit_code: ExitCode) -> str:
        """
        Words the command that finishes a published release after a run
        ending in `exit_code`, naming the closing and opening files this run
        was given.
        """
        words = ["mise", "release"]
        for flag, notes in (
            ("--closing", self.options.closing),
            ("--opening", self.options.opening)
        ):
            if notes:
                words += [flag, str(notes)]
        if exit_code == ExitCode.CHECKPOINT:
            words.append("--approve-notes")
        return join(words)

    def _rollover_writes(
        self,
        *,
        open_items : Sequence[MilestoneItem],
        opened     : Sequence[Milestone],
        released   : Milestone,
        rollover   : RolloverState,
        successor  : str
    ) -> tuple[str, ...]:
        """
        Names each write the rollover of the `released` milestone to
        `successor` sends, leaving out what `rollover` records as made and
        what GitHub and `origin` already hold.
        """
        number = rollover.next_milestone_number or next(
            (each.number for each in opened if each.title == successor),
            None
        )
        moving = any(
            not item.within(number) and item.number not in rollover.moved_items
            for item in open_items
        )
        return (
            *(() if number else (f"would open milestone {successor}",)),
            *(
                (f"would move open issues and pull requests to milestone {successor}",)
                if moving
                else ()
            ),
            *(
                ()
                if rollover.bumped_version == _target_version(successor)
                else self._bump_writes(
                    milestone  = number,
                    open_items = open_items,
                    successor  = successor,
                    tag        = released.version
                )
            ),
            f"would close milestone {released.title} with its closing notes"
        )

    def _still_owed(self, state: ReleaseState) -> str:
        """
        Names what the published release of `state` still owes `main`,
        taking it to be the version bump where `origin/main` cannot be read.
        """
        if successor := state.rollover.next_milestone:
            try:
                return MainNumbering.read(
                    checkout = self.checkout,
                    shell    = self.shell,
                    tag      = state.version,
                    target   = _target_version(successor)
                ).owed
            except (OSError, ValueError):
                pass

        return "version bump"

    def run(self) -> ReleaseResult:
        """
        Executes or resumes the release state machine from `INIT` to `DONE`,
        ending with `ExitCode.ERROR` where a command no stage answers fails
        or is not installed, or where rollover finds several version bump
        issues. A run that stops after publishing names the bump still owed.

        Returns:
            The result of the run.
        """
        messages: list[str] = []
        try:
            result = self._advance(messages)
            return result.model_copy(
                update = {"messages": (*result.messages, *self._owed(result.exit_code))}
            )
        except CalledProcessError as error:
            failure = (described(error), "Rerun to resume.")
        except UnnamedBump as error:
            failure = (
                str(error),
                "Leave one issue under that title, then rerun to resume."
            )
        except FileNotFoundError as error:
            if error.filename in ("gh", "git", "uv"):
                failure = (
                    f"`{error.filename}` is not installed or not on `PATH`.",
                    "Install it (`mise install` provides `gh` and `uv`), then rerun "
                    "through `mise release` to resume."
                )
            elif self._owed(ExitCode.ERROR):
                failure = (str(error),)
            else:
                raise
        except Exception as error:
            if not self._owed(ExitCode.ERROR):
                raise
            failure = (f"{type(error).__name__}: {error}",)
        return ReleaseResult(
            exit_code = ExitCode.ERROR,
            messages  = (*messages, *failure, *self._owed(ExitCode.ERROR)),
            stage     = None
        )


def _live_packed_records() -> Mapping[Tar, Packed]:
    """
    Computes live `Tar -> Packed` fingerprints from `data/` against the
    shipped station catalog for `snapshot.unmatched()` during preflight.
    """
    from tidemark.sources.gauges.catalog import Catalog
    from tidemark.tooling.cli.pack       import records

    return records(Catalog.shipped())


def _target_version(successor: str) -> str:
    """
    Reads the package version the milestone titled `successor` releases.
    """
    return Milestone(description=None, number=0, title=successor).version


def _unattested(error: CalledProcessError, version: str) -> tuple[str, str, str]:
    """
    Words the failed attestation check of the published release `version`.

    Returns:
        The failure, the command's own account, and what a rerun does.
    """
    return (
        f"Sigstore attestation verification failed for {version}",
        described(error),
        f"{version} is published. Rerun to verify it again and finish the "
        "rollover."
    )
