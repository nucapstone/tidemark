"""
Defines the fixtures the task tests share, meaning `drafted`, which
answers one read of the open milestones and the releases carrying `0.4.0`
as `Shipment.read` makes it, `headed`, which answers each fetch of `main`
and each read of the commit it heads, `listed`, which answers the read of
every page of a GitHub listing a task makes through `gh`, `milestoned`,
which answers the read of the open milestones `Milestone.opened` makes,
`load_task`, which imports a task script as a module, `pinning`, which
answers each read of the `packs.json` a commit holds, `placed`, which puts
a stand-in for a command a bash task runs ahead of the real one on the path,
`repository`, a scratch git repository on one commit, and `sited`, which
answers the reads of the site `🌊 Pages` built that `BuiltSite.read` makes.
"""

from collections.abc   import Collection, Iterable, Mapping, Sequence
from common.releases   import uploaded
from common.tasks      import Drafter, HEAD, Header, Lister, Pinner, Placer, Repository, Siter, TaskLoader
from importlib.util    import module_from_spec, spec_from_file_location
from json              import dumps
from os                import pathsep
from pathlib           import Path
from pytest            import Config, MonkeyPatch, TempPathFactory, fixture
from pytest_subprocess import FakeProcess
from sys               import modules
from task_io           import GhCall
from types             import ModuleType

from tidemark.sources.storage.releases import Milestone, Packs, Pin, Release


@fixture
def drafted(listed: Lister, milestoned: Lister) -> Drafter:
    """
    Answers one read of the open milestones and the releases carrying
    `0.4.0`, as `Shipment.read` in the rollover task makes it.

    Returns:
        A function registering those listings from the milestones it is
        given, whether each release is a draft, and the files each carries.
    """

    def answer(
        *,
        drafts     : Iterable[bool],
        milestones : Sequence[dict],
        assets     : Sequence[dict] = ()
    ):
        """
        Registers the listing of `milestones` and of a release carrying
        `0.4.0` for each of `drafts`, each carrying `assets`.
        """
        milestoned(list(milestones))
        listed(
            "releases",
            [
                {
                    "assets"   : list(assets),
                    "draft"    : draft,
                    "html_url" : "u",
                    "tag_name" : "0.4.0"
                }
                for draft in drafts
            ]
        )

    return answer


@fixture
def headed(fp: FakeProcess) -> Header:
    """
    Answers each fetch of `main` from `origin` and each read of the commit
    it heads through `fp`.

    Returns:
        A function registering a fetch and a read for each commit it is
        given, the reads answering with those commits in turn.
    """

    def answer(*heads: str):
        """
        Registers a fetch and a read of `main`'s head for each of `heads`.
        """
        fp.register(
            ["git", "fetch", "--quiet", "origin", "main"],
            occurrences = len(heads)
        )
        for head in heads:
            fp.register(["git", "rev-parse", "origin/main"], stdout=f"{head}\n")

    return answer


@fixture
def listed(fp: FakeProcess) -> Lister:
    """
    Answers the read of every page of a GitHub listing through `fp`.

    Returns:
        A function that registers the listing at a path as answering with
        the pages it is given, wrapped in one array as `--slurp` wraps them,
        and exiting with the status it is given.
    """

    def answer(path: str, *pages: list[dict], returncode: int = 0):
        """
        Registers the answer `gh` gives for the listing at `path`.
        """
        fp.register(
            GhCall.listing(path).argv,
            returncode = returncode,
            stdout     = dumps(pages)
        )

    return answer


@fixture
def milestoned(fp: FakeProcess) -> Lister:
    """
    Answers the read of every page of the open milestones `Milestone.opened`
    makes through `fp`.

    Returns:
        A function that registers the read as answering with the pages it
        is given, wrapped in one array as `--slurp` wraps them.
    """

    def answer(*pages: list[dict]):
        """
        Registers the answer `gh` gives for the open milestones.
        """
        fp.register(["gh", *Milestone.listing()], stdout=dumps(pages))

    return answer


@fixture(scope="session")
def load_task(pytestconfig: Config) -> TaskLoader:
    """
    Imports a task script as a module, so a test calls that script's checks
    directly.

    Returns:
        A loader taking a path under the worktree root.
    """
    def load(path: str) -> ModuleType:
        """
        Imports the script at `path` under the worktree root as a module
        named for its file stem, registered in `sys.modules` before it
        runs as the import system registers every module it imports, since
        `pydantic` reads that module back through `sys.modules` when a
        script parametrizes a generic model.
        """
        spec = spec_from_file_location(Path(path).stem, pytestconfig.rootpath / path)
        module = modules[spec.name] = module_from_spec(spec)
        spec.loader.exec_module(module)
        return module

    return load


@fixture
def pinning(monkeypatch: MonkeyPatch, pins: Path) -> Pinner:
    """
    Answers each read of the `packs.json` a commit holds, as `Packs.at`
    makes it, without `git`.

    Returns:
        A function pinning each file it is given under the digest `uploaded`
        lists for it and a size of one byte for each letter of its name, to
        the earlier release `earlier` names for it where it names one, held
        by each commit `heads` names and by no other, which keeps each
        file `kept` names, or every one where it names none, in the release
        cache as the bytes of its name, and returns the record.
    """

    def answer(
        *names  : str,
        earlier : Mapping[str, str]    = {},
        heads   : Collection[str]      = (HEAD,),
        kept    : Iterable[str] | None = None
    ) -> Packs:
        """
        Pins `names` at each of `heads`, to the release `earlier` names for
        each, keeping `kept` in the cache.
        """
        packs = Packs(
            assets = frozendict(
                {
                    name: Pin(
                        digest  = uploaded(name)["digest"],
                        release = earlier.get(name),
                        size    = len(name)
                    )
                    for name in names
                }
            ),
            parts = "0" * 64
        )
        monkeypatch.setattr(
            Packs,
            "at",
            classmethod(lambda cls, ref: packs if ref in heads else None)
        )

        Release.cache().mkdir(exist_ok=True, parents=True)
        for name in names if kept is None else kept:
            packs.assets[name].kept.write_bytes(name.encode())

        return packs

    return answer


@fixture
def placed(monkeypatch: MonkeyPatch, tmp_path_factory: TempPathFactory) -> Placer:
    """
    Puts a folder of the test's own first on the path, apart from `tmp_path`
    so a task run over a scratch copy there never lists it, and a command a
    bash task runs reaches a stand-in written into it ahead of the real one.

    Returns:
        A function writing the shell script it is given, under `/bin/sh`, as
        an executable stand-in for each command it names, and returning the
        folder holding them.
    """
    folder = tmp_path_factory.mktemp("stand-ins")
    monkeypatch.setenv("PATH", str(folder), prepend=pathsep)

    def place(script: str, *names: str) -> Path:
        """
        Writes `script` as the stand-in for each of `names`.
        """
        for name in names:
            stand_in = folder / name
            stand_in.write_text(f"#!/bin/sh\n{script}", encoding="utf-8")
            stand_in.chmod(0o755)

        return folder

    return place


@fixture
def repository(tmp_path: Path) -> Repository:
    """
    Lays out a scratch git repository in `tmp_path` on one commit holding
    its `.gitignore`.
    """
    made = Repository(tmp_path)
    made.git("init", "--quiet")
    made.committed({".gitignore": "/.cache/\n"})

    return made


@fixture
def sited(fp: FakeProcess) -> Siter:
    """
    Answers through `fp` the reads `BuiltSite.read` in the rollover task
    makes of the runs on `HEAD` and of the artifacts each attached.

    Returns:
        A function registering a successful run of `🌊 Pages` for each
        number it is given, each keeping its coverage report and, unless
        `expired` names the run, its site, below a later run of `🌊 Pages`
        that failed and one of `🌊 Draft`.
    """

    def answer(built: Iterable[int], *, expired: Collection[int] = ()):
        """
        Registers those runs and the site each attached.
        """
        fp.register(
            GhCall.api(f"actions/runs?head_sha={HEAD}&per_page=100").argv,
            stdout = dumps(
                {
                    "workflow_runs": [
                        {
                            "conclusion"  : conclusion,
                            "html_url"    : f"runs/{number}",
                            "id"          : number,
                            "path"        : f".github/workflows/{workflow}",
                            "head_commit" : {"tree_id": "tree"}
                        }
                        for conclusion, number, workflow in (
                            ("failure", 99, "pages.yml"),
                            ("success", 98, "draft.yml"),
                            *(("success", number, "pages.yml") for number in built)
                        )
                    ]
                }
            )
        )
        for number in built:
            fp.register(
                GhCall.api(f"actions/runs/{number}/artifacts").argv,
                stdout = dumps(
                    {
                        "artifacts": [
                            {"expired": False, "id": 8, "name": "coverage"},
                            {
                                "expired" : number in expired,
                                "id"      : 7,
                                "name"    : "github-pages"
                            }
                        ]
                    }
                )
            )

    return answer
