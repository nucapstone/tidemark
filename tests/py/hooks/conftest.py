"""
Defines the fixtures the hook tests share, covering the checkout the hooks
resolve a written file against, the workspace above a posed worktree and the
linked `.claude` directory it carries, a directory outside every checkout,
the free space the disk advisory reads, either stubbed or the host's own,
the project folder holding a session's transcript and the handoff folder
beside it, and a checkout whose branch carries an unfinished build's log.
"""

from common.hooks import Project, ROOT, SCRATCH
from json         import dumps
from pathlib      import Path
from pytest       import FixtureRequest, MonkeyPatch, fixture
from shutil       import disk_usage
from types        import SimpleNamespace

from hooks       import sweep
from hooks.paths import Build, Checkout


@fixture
def building(tmp_path: Path) -> Path:
    """
    Lays out a worktree on the branch of issue 24, whose `--no-user` build
    has run its first step and left the next one open ahead of `/commit`.
    """
    root      = tmp_path / "worktrees" / "24-slug"
    directory = tmp_path / ".bare" / "worktrees" / "24-slug"
    log       = root / ".cache" / "build" / "24.json"
    log.parent.mkdir(parents=True)
    directory.mkdir(parents=True)
    (root / ".git").write_text(f"gitdir: {directory}\n", encoding="utf-8")
    (directory / "HEAD").write_text("ref: refs/heads/24/slug\n", encoding="utf-8")
    log.write_text(
        dumps(
            {
                "mode"  : "no-user",
                "tasks" : [
                    {"state": "completed", "task": "Read context"},
                    {"state": "pending", "task": "Cruft round 1"},
                    {"state": "pending", "task": "Proceed → /commit"},
                    {"state": "pending", "task": "Graybeard review"}
                ]
            }
        ),
        encoding = "utf-8"
    )

    return root


@fixture
def checkout() -> Checkout:
    """
    Builds the checkout the hooks resolve a written file against, the one
    root every hook case joins a relative path to.
    """
    return Checkout()


@fixture(autouse=True)
def free(monkeypatch: MonkeyPatch, request: FixtureRequest):
    """
    Sets the free space the disk advisory reads to the bytes a case names
    through an indirect parameter, or to a pebibyte, well above the floor,
    where it names none, so a runner's small disk leaves every session
    verdict unchanged.
    """
    left = getattr(request, "param", 2**50)
    monkeypatch.setattr(sweep, "disk_usage", lambda path: SimpleNamespace(free=left))


@fixture
def hosted(monkeypatch: MonkeyPatch):
    """
    Restores the free space the host's own volume reports in place of the
    stub the autouse `free` sets, so a verdict built in process reads the
    disk state a hook run as a command reads.
    """
    monkeypatch.setattr(sweep, "disk_usage", disk_usage)


@fixture(autouse=True)
def logless(monkeypatch: MonkeyPatch):
    """
    Reads no build log inside this checkout, so a build running these tests
    over its own log leaves every commit verdict unchanged.
    """
    read = Build.read
    monkeypatch.setattr(
        Build,
        "read",
        lambda path: Build() if path.is_relative_to(ROOT) else read(path)
    )


@fixture
def linked(workspace: Path) -> Path:
    """
    Lays out a workspace carrying the `.claude` directory a session started
    there reads its agents, settings, hooks, and skills from. A case starts
    in this state unless it poses a workspace with no linked agents or
    skills, or a checkout with no workspace above it.
    """
    for piece in ("agents", "skills"):
        (workspace / ".claude" / piece).mkdir(parents=True)

    return workspace


@fixture
def project(tmp_path: Path) -> Project:
    """
    Lays out a folder in a posed Claude Code directory for the project,
    holding this session's empty transcript, for the handoff cases.
    """
    root = tmp_path / "projects" / "-tidemark"
    root.mkdir(parents=True)
    (root / "own.jsonl").touch()

    return Project(root)


@fixture(scope="session")
def scratch() -> Path:
    """
    Supplies a directory outside every checkout, so a case can pose a file
    that no repository rule and no parent-level rule matches.
    """
    return SCRATCH


@fixture
def workspace(monkeypatch: MonkeyPatch, tmp_path: Path) -> Path:
    """
    Points the hooks' `Checkout` at a worktree inside `tmp_path` and returns
    the workspace above it, so a case for the untracked trees beside a bare
    clone's worktrees reads the same in a worktree and in a plain clone.
    """
    monkeypatch.setattr(
        Checkout,
        "repository",
        classmethod(lambda cls: tmp_path / "worktrees" / "24-slug")
    )

    return tmp_path
