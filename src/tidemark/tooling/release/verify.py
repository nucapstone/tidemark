"""
Unifies release verification with external replay parity: runs a single
empty-Hamilton `prove()` with one `ComparedTables.overridden` evaluation,
batches all 24 `Samples.restaged` comparisons in memory, verifies
staged packs, `NOTICE.md`, `site.tar`, and first-class non-pack media
(`talk-*.webm`) listed in `manifest.json` and `licenses.toml`, executes
`tidemark replay --from <staging> --check`, and caches `ProofRecord` keyed
by `head^{tree}` and the digest of `site.tar`.
"""

from collections.abc            import Callable, Collection
from concurrent.futures.process import BrokenProcessPool
from contextlib                 import contextmanager
from datetime        import UTC, datetime
from io              import StringIO
from multiprocessing import get_context
from os              import environ
from pathlib         import Path
from pydantic        import AwareDatetime, BaseModel, ValidationError
from random          import Random
from rich.console    import Console
from subprocess      import CalledProcessError
from tempfile        import TemporaryDirectory
from typing          import Any, ClassVar, Literal, Self

from tidemark.site.citations.licenses   import Licensing
from tidemark.site.identity.logs        import routed
from tidemark.site.identity.terminal    import Screen
from tidemark.sources.storage.atomic    import locked, published, version
from tidemark.sources.storage.oci       import OciLayout, SnapshotManifest
from tidemark.sources.storage.store     import Fingerprint, Store
from tidemark.tooling.release.hub       import ReleaseShell
from tidemark.tooling.release.preflight import is_media_asset
from tidemark.tooling.release.state     import ReleaseManifest
from tidemark.tooling.repo.replays      import Check
from tidemark.tooling.repo.verification import Verification

SAMPLED_PARTS = 8
"""
Parts drawn per SWOT fetch during `Samples.restaged` verification (3 fetches
x 8 parts = 24 in-memory comparisons).
"""


class CoveredTree(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Inputs covered by a cached `ProofRecord`, keyed by `head^{tree}` so
    re-commits with identical trees reuse passing proofs.
    """

    locked: ClassVar[tuple[str, ...]] = (
        ".mise/mise.lock", "docs/bun.lock", "uv.lock"
    )
    """
    Lockfiles pinning the verification environment below the repository root.
    """

    locks: frozendict[str, str]
    """
    SHA-256 digests of the repository's lockfiles.
    """

    snapshot_digest: str
    """
    Pinned OCI data snapshot digest (`sha256:...`).
    """

    tree: str
    """
    Git tree SHA (`head^{tree}`) of the verified commit.
    """

    def differing(self, other: Self) -> list[str]:
        """
        Lists inputs that differ between this record and `other`.
        """
        diff: list[str] = []
        if self.tree != other.tree:
            diff.append("tree")
        if self.snapshot_digest != other.snapshot_digest:
            diff.append("data.toml")
        changed_locks = sorted(
            {name for name, _ in self.locks.items() ^ other.locks.items()}
        )
        diff.extend(changed_locks)
        return diff

    @classmethod
    def read(
        cls,
        *,
        checkout        : Path,
        snapshot_digest : str,
        tree            : str
    ) -> Self:
        """
        Hashes each lockfile in `checkout` beside `tree` and
        `snapshot_digest`.
        """
        return cls(
            locks = {
                name: Fingerprint.digest(checkout / name)
                for name in cls.locked
                if (checkout / name).is_file()
            },
            snapshot_digest = snapshot_digest,
            tree            = tree
        )


class ProveResult(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Outcome of running or reusing a unified release proof.
    """

    checks: tuple[Check, ...]
    """
    Checks executed or loaded from cache.
    """

    passed: bool
    """
    Whether every check, in-memory restage, manifest audit, and staged replay
    passed.
    """

    drawn_keys: tuple[str, ...] = ()
    """
    Part keys drawn and verified during in-memory `Samples.restaged`.
    """

    errors: tuple[str, ...] = ()
    """
    Human-readable failure diagnostics collected during verification.
    """

    restaged_failed: tuple[str, ...] = ()
    """
    Part names whose in-memory restage differed from the stored samples.
    """

    reused: bool = False
    """
    Whether this result was satisfied by a tree-matched cached `ProofRecord`.
    """


class StagedParts(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Record of SWOT part stamps already verified by earlier
    `Samples.restaged` runs, persisted under `.cache/release/staged.json`.
    """

    parts: frozenset[str] = frozenset()
    """
    Serialized `Restaged` part keys previously checked.
    """

    @classmethod
    def read(cls, path: Path) -> Self:
        """
        Reads previously checked part keys from `path`, defaulting to empty.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return cls()

    def write(self, path: Path):
        """
        Writes this record atomically via `Store.replacing`.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


class ProofRecord(
    BaseModel,
    extra                    = "forbid",
    frozen                   = True,
    use_attribute_docstrings = True
):
    """
    Cached passing proof keyed by `CoveredTree` (`head^{tree}`, snapshot
    digest, and lockfiles) and the digest of `site.tar`.
    """

    checks: tuple[Check, ...]
    """
    Checks executed during the unified proof.
    """

    covered: CoveredTree
    """
    Inputs covered by this passing proof.
    """

    ended: AwareDatetime
    """
    UTC timestamp when this proof finished.
    """

    site_sha256: str
    """
    SHA-256 digest of the `site.tar` the staged replay compared.
    """

    replay_passed: bool = True
    """
    Whether `tidemark replay --from <staging> --check` succeeded.
    """

    restaged_failed: tuple[str, ...] = ()
    """
    SWOT parts whose in-memory restage differed (empty on a passing proof).
    """

    @property
    def summary(self) -> str:
        """
        Human-readable summary naming the verified tree and completion time.
        """
        return (
            f"tree {self.covered.tree[:12]} was proved at "
            f"{self.ended:%Y-%m-%d %H:%M} UTC"
        )

    @classmethod
    def read(cls, path: Path) -> Self | None:
        """
        Reads a recorded proof from `path`, returning `None` if absent or
        unreadable.
        """
        try:
            return cls.model_validate_json(path.read_bytes())
        except (FileNotFoundError, ValidationError):
            return None

    def write(self, path: Path):
        """
        Writes this proof atomically via `Store.replacing`.
        """
        path.parent.mkdir(exist_ok=True, parents=True)
        with Store.replacing(path) as partial:
            partial.write_text(
                self.model_dump_json(indent=2) + "\n",
                encoding = "utf-8"
            )


@contextmanager
def _empty_hamilton_cache():
    """
    Temporarily points `HAMILTON_CACHE_DIR` at a fresh empty directory so
    `prove_in_process` computes every step from scratch without mutating the
    shared `.cache/hamilton/`.
    """
    previous = environ.get("HAMILTON_CACHE_DIR")
    with TemporaryDirectory(prefix="tidemark-prove-hamilton.") as folder:
        environ["HAMILTON_CACHE_DIR"] = folder
        try:
            yield Path(folder)
        finally:
            if previous is None:
                environ.pop("HAMILTON_CACHE_DIR", None)
            else:
                environ["HAMILTON_CACHE_DIR"] = previous


def _command_check(argv: tuple[str, ...], checkout: Path, shell: ReleaseShell) -> Check:
    """
    Runs `argv` in `checkout` as one check, whose lines are what it printed,
    under its exit status or signal where it failed.
    """
    completed = shell.run(argv, cwd=checkout)
    failure   = (
        [str(CalledProcessError(completed.returncode, list(argv)))]
        if completed.returncode
        else []
    )
    printed = f"{completed.stdout}\n{completed.stderr}".splitlines()
    return Check(
        command = " ".join(argv),
        lines   = [*failure, *(line for line in printed if line.strip())],
        passed  = not completed.returncode
    )


def _origin_failures(
    command  : Literal["compare", "measure", "schedule"],
    recorded : Any
) -> list[str]:
    """
    Runs `recorded.stopped(command, ..., check=True)` into an in-memory
    `Screen` and returns any failure lines reported before computing.
    """
    buffer  = StringIO()
    console = Console(file=buffer, no_color=True, width=200)
    shown   = Screen(console=console, errors=console)
    if not recorded.stopped(command, shown, check=True):
        return []
    return [line for line in buffer.getvalue().splitlines() if line.strip()]


def prove_apart(
    checkout     : Path,
    *,
    shell        : ReleaseShell,
    checked_keys : Collection[str] = ()
) -> tuple[list[Check], list[str], list[str]]:
    """
    Runs `prove_in_process` in a worker process that ends with it, then
    `data:catalog -- --check` and `docs:render -- --check` from this one, so
    no command starts from the process that ran the proof.

    Returns:
        `(checks, restaged_failed, drawn_keys)`.

    Raises:
        RuntimeError: When the worker ends without a result, or a table
                      changes while the proof and its commands run.
    """
    with published() as journal:
        journal.parent.mkdir(exist_ok=True, parents=True)
        generation = version(journal.parent.stat())

    with routed(context=get_context("spawn"), workers=1) as worker:
        proof = worker.submit(
            prove_in_process,
            checkout,
            checked_keys = checked_keys
        )
        # The pool's error omits the exit code of a worker not yet reaped
        [process] = worker._processes.values()

    try:
        checks, restaged_failed, drawn_keys = proof.result()
    except BrokenProcessPool as error:
        raise RuntimeError(
            "\n".join(
                (
                    "The proof's process ended without a result, with exit "
                    f"code {process.exitcode}.",
                    str(error.__cause__ or "").strip("\n'")
                )
            ).rstrip()
        ) from error

    checks.extend(
        _command_check(("mise", "run", task, "--", "--check"), checkout, shell)
        for task in ("data:catalog", "docs:render")
    )
    with published():
        if version(journal.parent.stat()) != generation:
            raise RuntimeError("Tables changed during release verification")

    return checks, restaged_failed, drawn_keys


def prove_in_process(
    checkout      : Path,
    *,
    checked_keys  : Collection[str]          = (),
    cores_factory : Callable[[], Any] | None = None,
    drawing       : Random | None            = None,
    sampled       : int = SAMPLED_PARTS
) -> tuple[list[Check], list[str], list[str]]:
    """
    Runs a single empty-Hamilton verification pass validating recorded
    inputs through `Origins.stopped`, evaluating `ComparedTables.overridden`
    exactly once across `Comparison`, `Tides`, `Accuracy`, and
    `Temperature`, computing `Findings` and `Schedule` on the same shared
    empty-Hamilton graph, and batching all 24 `Samples.restaged` comparisons
    in memory. The comparison and measurement tables pass within the
    numerical limits a replay reads, and the schedule tables only where they
    match exactly.

    Returns:
        `(checks, restaged_failed, drawn_keys)`.
    """
    from tidemark.analysis.matchup.comparison import ComparedTables, Comparison
    from tidemark.analysis.matchup.findings   import Findings
    from tidemark.analysis.network.fitted     import Accuracy
    from tidemark.analysis.pipeline.graph     import Graph
    from tidemark.analysis.temperature.fitted import Temperature
    from tidemark.analysis.tides.fitted       import Tides
    from tidemark.site.identity.logs          import pool
    from tidemark.sources.swot.origins        import Origins
    from tidemark.sources.swot.samples        import Restaged, Samples
    from tidemark.sources.swot.schedule       import Schedule

    checks: list[Check] = []
    root                = Store().root
    root.mkdir(exist_ok=True, parents=True)
    with locked(root), published(), _empty_hamilton_cache():
        recorded = Origins.shipped()
        graph    = Graph.over()
        overrides: dict[str, object] = {}

        compare_stopped = _origin_failures("compare", recorded)
        if compare_stopped:
            checks.append(
                Check(
                    command = "tidemark compare --check (unified)",
                    lines   = compare_stopped,
                    passed  = False
                )
            )
        else:
            overrides = ComparedTables.overridden(graph, recorded, update=True)
            checks.append(
                Check.verified(
                    "tidemark compare --check (unified)",
                    [
                        (
                            tables.shipped(),
                            tables.computed(
                                graph,
                                recorded,
                                overrides = overrides,
                                update    = False
                            )
                        )
                        for tables in (Comparison, Tides, Accuracy, Temperature)
                    ]
                )
            )

        measure_stopped = _origin_failures("measure", recorded)
        if measure_stopped:
            checks.append(
                Check(
                    command = "tidemark measure --check (unified)",
                    lines   = measure_stopped,
                    passed  = False
                )
            )
        else:
            measure_overrides: dict[str, object] = {}
            if recorded and recorded.measure:
                if recorded.measure == recorded.compare and overrides:
                    measure_overrides = {
                        key: overrides[key]
                        for key in ("gnss", "samples", "series")
                        if key in overrides
                    }
                    if measure_overrides:
                        live_findings = Findings(
                            **graph.compute(
                                *Findings.model_fields,
                                overrides = measure_overrides
                            )
                        )
                    else:
                        live_findings = Findings.computed(graph, None, update=False)
                else:
                    live_findings = Findings.computed(graph, recorded, update=False)
            else:
                live_findings = Findings.computed(graph, None, update=False)

            checks.append(
                Check.verified(
                    "tidemark measure --check (unified)",
                    [(Findings.shipped(), live_findings)]
                )
            )

        schedule_stopped = _origin_failures("schedule", recorded)
        if schedule_stopped:
            checks.append(
                Check(
                    command = "tidemark schedule --check (unified)",
                    lines   = schedule_stopped,
                    passed  = False
                )
            )
        else:
            reuse_tracks = bool(
                recorded
                and overrides
                and "tracks" in overrides
                and (
                    recorded.schedule == recorded.compare
                    or (
                        bool(recorded.schedule)
                        and recorded.parts("schedule") == {
                            folder: recorded.parts("compare").get(folder)
                            for folder in recorded.parts("schedule")
                        }
                    )
                )
            )
            if reuse_tracks:
                live_schedule = Schedule(
                    **graph.compute(
                        *Schedule.model_fields,
                        overrides = {"tracks": overrides["tracks"]}
                    )
                )
            else:
                live_schedule = Schedule.computed(graph, recorded)

            schedule_drift = Schedule.shipped().drift(live_schedule)
            checks.append(
                Check(
                    command      = "tidemark schedule --check (unified)",
                    lines        = schedule_drift,
                    passed       = not schedule_drift,
                    verification = Verification(
                        exact_exit = 1,
                        verdict    = "failed"
                    ) if schedule_drift else None
                )
            )

    checked_restaged: set[Restaged] = set()
    for raw in checked_keys:
        try:
            checked_restaged.add(Restaged.model_validate_json(raw))
        except ValidationError:
            continue

    with cores_factory() if cores_factory is not None else pool() as cores:
        alike = Samples.over().restaged(
            checked_restaged,
            cores,
            sampled,
            drawing or Random()
        )

    return (
        checks,
        [part.name for part, held in alike.items() if not held],
        [part.model_dump_json() for part in alike]
    )


def run_staged_replay(checkout: Path, shell: ReleaseShell, staging: Path) -> Check:
    """
    Executes `tidemark replay --from <staging> --check` to establish
    external replay parity over staged packs, `NOTICE.md`, and `site.tar`.
    """
    return _command_check(
        argv     = ("tidemark", "replay", "--from", str(staging), "--check"),
        checkout = checkout,
        shell    = shell
    )


def verify_staging_manifest(
    *,
    layout    : OciLayout,
    licensing : Licensing,
    manifest  : ReleaseManifest,
    snapshot  : SnapshotManifest,
    staging   : Path
) -> list[str]:
    """
    Verifies that `staging` holds every anchor asset listed in `manifest`
    (`site.tar`, `NOTICE.md`, and any first-class `talk-*.webm` media) with
    matching SHA-256 and byte size, that `licenses.toml` covers every asset,
    and that `layout` holds every pack layer pinned by `snapshot`.

    Returns:
        Sorted list of verification errors (empty when valid).
    """
    errors: list[str] = []

    if manifest.snapshot_digest != snapshot.digest:
        errors.append(
            f"manifest snapshot_digest {manifest.snapshot_digest} does not match "
            f"data.toml digest {snapshot.digest}"
        )

    present_roles = {asset.role for asset in manifest.assets}
    for missing_role in sorted({"notice", "site"} - present_roles):
        errors.append(f"manifest lacks required {missing_role} asset")

    for asset in manifest.assets:
        if (
            {"NOTICE.md": "notice", "site.tar": "site"}.get(asset.name) != asset.role
            and not (asset.role == "media" and is_media_asset(asset.name))
        ):
            errors.append(f"Invalid release asset {asset.name}")
            continue
        if licensing.lacking(assets=[asset.name], files=()):
            errors.append(f"{asset.name} is not covered by {Licensing.file}")

        staged_file = staging / asset.name
        if not staged_file.is_file():
            errors.append(f"staging directory lacks {asset.name}")
            continue

        actual_size = staged_file.stat().st_size
        if actual_size != asset.size:
            errors.append(
                f"{asset.name} size {actual_size} differs from manifest {asset.size}"
            )
            continue

        actual_sha = Fingerprint.digest(staged_file)
        if actual_sha != asset.sha256:
            errors.append(
                f"{asset.name} sha256:{actual_sha} differs from manifest "
                f"sha256:{asset.sha256}"
            )
        if asset.role == "notice" and asset.sha256 != snapshot.notice.hexdigest:
            errors.append(
                f"{asset.name} sha256:{asset.sha256} does not match "
                f"data.toml notice {snapshot.notice.digest}"
            )

    for missing in snapshot.problems(layout):
        errors.append(f"OCI layout lacks verified layer or manifest {missing}")

    return sorted(errors)


def prove(
    *,
    checkout          : Path,
    layout            : OciLayout,
    licensing         : Licensing,
    manifest          : ReleaseManifest,
    proof_path        : Path,
    shell             : ReleaseShell,
    snapshot          : SnapshotManifest,
    staged_path       : Path,
    staging           : Path,
    in_process_result : tuple[list[Check], list[str], list[str]] | None = None,
    now               : datetime | None = None,
    prover: Callable[..., tuple[list[Check], list[str], list[str]]] | None = None,
    replay_runner: Callable[[Path, ReleaseShell, Path], Check] | None      = None
) -> ProveResult:
    """
    Runs or reuses the unified release proof keyed by `head^{tree}`.

    1. Verifies `manifest.json`, `licenses.toml`, staged anchor assets, and
       OCI pack blobs (`verify_staging_manifest`), where an error ends the
       proof beside whatever checks are already computed or saved.
    2. Checks `proof_path` for a cached `ProofRecord` matching `CoveredTree`
       and the manifest's `site.tar` digest.
    3. Uses `in_process_result` (when overlapped concurrently with GHCR push
       and `🌊 Pages` `build`) or executes `prove_apart` (single
       empty-Hamilton `ComparedTables.overridden` + batched in-memory 24-part
       `Samples.restaged`, in a process of its own).
    4. Executes `tidemark replay --from <staging> --check` for external replay
       parity.
    5. Persists passing `ProofRecord` and updated `StagedParts` atomically.
    """
    covered = CoveredTree.read(
        checkout        = checkout,
        snapshot_digest = snapshot.digest,
        tree            = manifest.tree
    )
    manifest_errors = verify_staging_manifest(
        layout    = layout,
        licensing = licensing,
        manifest  = manifest,
        snapshot  = snapshot,
        staging   = staging
    )
    site_sha256 = next(
        (asset.sha256 for asset in manifest.assets if asset.role == "site"),
        ""
    )
    proof  = ProofRecord.read(proof_path)
    cached = (
        proof
        if proof
        and not covered.differing(proof.covered)
        and proof.site_sha256 == site_sha256
        else None
    )
    if manifest_errors:
        return ProveResult(
            checks = (
                cached.checks
                if cached
                else tuple(in_process_result[0] if in_process_result else ())
            ),
            errors = tuple(manifest_errors),
            passed = False
        )

    if cached:
        return ProveResult(
            checks = cached.checks,
            passed = True,
            reused = True
        )

    staged = StagedParts.read(staged_path)
    if in_process_result is not None:
        checks, restaged_failed, drawn_keys = in_process_result
    else:
        checks, restaged_failed, drawn_keys = (prover or prove_apart)(
            checkout,
            checked_keys = staged.parts,
            shell        = shell
        )

    replay_check = (replay_runner or run_staged_replay)(checkout, shell, staging)
    all_checks   = (*checks, replay_check)

    errors: list[str] = [
        *(f"{check.command} failed" for check in all_checks if not check.passed),
        *(
            [f"restaged samples differed: {', '.join(restaged_failed)}"]
            if restaged_failed
            else []
        )
    ]

    passed = not errors
    if passed:
        StagedParts(parts=staged.parts.union(drawn_keys)).write(staged_path)
        ProofRecord(
            checks          = all_checks,
            covered         = covered,
            ended           = now or datetime.now(UTC),
            replay_passed   = replay_check.passed,
            restaged_failed = (),
            site_sha256     = site_sha256
        ).write(proof_path)

    return ProveResult(
        checks          = all_checks,
        drawn_keys      = tuple(drawn_keys),
        errors          = tuple(errors),
        passed          = passed,
        restaged_failed = tuple(restaged_failed)
    )
