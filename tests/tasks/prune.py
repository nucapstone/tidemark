"""
Pins which cache entries the prune task treats as replaced and how it
deletes one. The tests load the task script, pass it cache entries built in
memory, and answer every `gh` command it runs through `pytest-subprocess`,
so no test runs `gh`.
"""

from collections.abc   import Callable
from common.tasks      import TaskLoader
from dataclasses       import asdict
from functools         import partial
from json              import dumps
from pytest            import CaptureFixture, Config, fixture, mark, raises
from pytest_subprocess import FakeProcess
from runpy             import run_path
from types             import ModuleType
from typing            import Any


@fixture
def entry(prune: ModuleType) -> Callable[..., Any]:
    """
    Poses one cache entry as the task reads it from `gh cache list --json`,
    with id 1 and one byte, saved on `main` at the start of 2026-09-01,
    unless a test passes another value for the field.
    """
    return partial(
        prune.Entry,
        createdAt   = "2026-09-01T00:00:00.000Z",
        id          = 1,
        ref         = "refs/heads/main",
        sizeInBytes = 1
    )


@fixture
def prune(load_task: TaskLoader) -> ModuleType:
    """
    Loads the prune task script.
    """
    return load_task(".mise/tasks/gha/prune.py")


@mark.parametrize(
    "records, replaced_keys",
    [
        (
            [
                ("uv-Linux-bbb", "2026-09-01T17:48:52.000Z"),
                ("uv-Linux-aaa", "2026-09-01T04:12:09.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z"),
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z")
            ],
            ["uv-Linux-aaa"]
        ),
        (
            [("uv-Linux-aaa", "2026-09-01T00:00:00.000Z")],
            []
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-macOS-bbb", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                (
                    "mise-v1-linux-x64-ubuntu26-2026.9.12-aaa",
                    "2026-09-01T00:00:00.000Z"
                ),
                ("mise-v1-linux-x64-ubuntu26-2026.10.0-bbb", "2026-09-02T00:00:00.000Z")
            ],
            ["mise-v1-linux-x64-ubuntu26-2026.9.12-aaa"]
        ),
        (
            [
                (
                    "mise-v1-linux-x64-ubuntu26-2026.9.12-a920-aaa",
                    "2026-09-01T00:00:00.000Z"
                ),
                (
                    "mise-v1-linux-x64-ubuntu26-2026.10.0-a920-bbb",
                    "2026-09-02T00:00:00.000Z"
                )
            ],
            ["mise-v1-linux-x64-ubuntu26-2026.9.12-a920-aaa"]
        ),
        (
            [
                (
                    "mise-v1-linux-x64-ubuntu26-2026.9.12-a920-aaa",
                    "2026-09-01T00:00:00.000Z"
                ),
                (
                    "mise-v1-linux-x64-ubuntu26-2026.10.0-b48e-bbb",
                    "2026-09-02T00:00:00.000Z"
                )
            ],
            []
        ),
        (
            [
                ("mise-v1-linux-x64-ubuntu24-2026.9.6-aaa", "2026-09-01T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu26-2026.10.0-bbb", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("site-0.21.0", "2026-09-01T00:00:00.000Z"),
                ("kit-0.21.0", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("uv-Linux-3.13-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-3.14-bbb", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("hashless", "2026-09-01T00:00:00.000Z"),
                ("hashless", "2026-09-02T00:00:00.000Z")
            ],
            []
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-02T00:00:00.000Z"),
                ("uv-Linux-ccc", "2026-09-03T00:00:00.000Z")
            ],
            ["uv-Linux-aaa", "uv-Linux-bbb"]
        ),
        (
            [
                ("uv-Linux-aaa", "2026-09-01T00:00:00.000Z"),
                ("uv-Linux-bbb", "2026-09-04T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "2026-09-02T00:00:00.000Z"),
                ("mise-v1-linux-x64-ubuntu24-2026.9.1-ddd", "2026-09-03T00:00:00.000Z")
            ],
            ["mise-v1-linux-x64-ubuntu24-2026.9.1-ccc", "uv-Linux-aaa"]
        ),
        ([], [])
    ],
    ids = [
        "two entries saved on one day are ordered by time",
        "the older of two entries is deleted",
        "the order of the listing does not change which entry is deleted",
        "the only entry of a generation is kept",
        "entries from two runner operating systems form separate generations",
        "a newer mise release replaces the archive of the older",
        "a newer mise release replaces the older archive of one tool set",
        "archives of two tool sets stay apart across mise releases",
        "archives from two runner images stay apart across mise releases",
        "a release at the end of a key stands as its hash",
        "a version of two dotted numbers starts a separate generation",
        "a key with no hash to remove is never deleted",
        "every entry but the newest of a generation is deleted",
        "each generation has its own older entry deleted",
        "nothing is deleted from an empty listing"
    ]
)
def test_replaced_returns_all_but_the_newest_entry_of_each_generation(
    entry         : Callable[..., Any],
    prune         : ModuleType,
    records       : list[tuple[str, str]],
    replaced_keys : list[str]
):
    """
    Asserts that the task returns every entry that a newer entry of the same
    generation replaces, and never returns the newest entry of a generation
    or an entry whose key holds no hash to remove.
    """
    entries = [entry(createdAt=created, key=key) for key, created in records]

    assert [
        replaced.key for replaced in prune.Caches(entries).replaced
    ] == replaced_keys


@mark.parametrize(
    "text, cache, digest, release",
    [
        (
            "mise-v1-linux-x64-ubuntu26-2026.10.0-fff", "mise-v1-linux-x64-ubuntu26",
            "fff", "2026.10.0"
        ),
        (
            "mise-v1-linux-x64-ubuntu26-2026.10.0-a920-fff",
            "mise-v1-linux-x64-ubuntu26-a920",
            "fff",
            "2026.10.0"
        ),
        ("bun-Linux-fff", "bun-Linux", "fff", None),
        ("site-0.21.0", "site", "0.21.0", None),
        ("uv-Linux-3.13-aaa", "uv-Linux-3.13", "aaa", None),
        ("hashless", "", None, None),
        ("1.2.3-uv-aaa", "1.2.3-uv", "aaa", None),
        ("uv-Linux-1.2.3rc1-aaa", "uv-Linux-1.2.3rc1", "aaa", None)
    ],
    ids = [
        "a mise archive of every tool", "a mise archive of one tool set",
        "a key naming no release", "a release at the end of a key is its hash",
        "two dotted numbers name no release", "a key with no hash",
        "the opening part names no release", "a release is a whole part"
    ]
)
def test_a_key_reads_its_cache_its_hash_and_its_release(
    cache   : str,
    digest  : str | None,
    prune   : ModuleType,
    release : str | None,
    text    : str
):
    """
    Asserts that a key reads as the cache it names, the hash after its last
    `-`, and the mise release between the first part and the hash, where a
    release is three numbers joined by `.`.
    """
    assert prune.Key.read(text) == prune.Key(
        cache   = cache,
        digest  = digest,
        release = release
    )


@mark.parametrize(
    "code, accepted, reported",
    [
        (0, True, "uv-Linux-aaa deleted, 11 bytes"),
        (1, False, "::warning::uv-Linux-aaa not deleted, HTTP 404: no such cache")
    ],
    ids = [
        "an accepted delete returns True",
        "a refused delete prints the error gh reported"
    ]
)
def test_delete_reports_whether_github_accepted_it(
    accepted : bool,
    capsys   : CaptureFixture[str],
    code     : int,
    entry    : Callable[..., Any],
    fp       : FakeProcess,
    reported : str
):
    """
    Asserts that deleting an entry runs `gh cache delete` with that entry's
    id and nothing else, returns whether GitHub accepted the request, and
    prints the result, including the error `gh` reported when GitHub refused
    it.
    """
    fp.register(
        ["gh", "cache", "delete", "7"],
        returncode = code,
        stderr     = "HTTP 404: no such cache"
    )

    assert entry(id=7, key="uv-Linux-aaa", sizeInBytes=11).delete() is accepted
    assert reported in capsys.readouterr().out
    assert list(fp.calls) == [["gh", "cache", "delete", "7"]]


def test_a_failed_listing_stops_the_run_before_any_delete(
    fp    : FakeProcess,
    prune : ModuleType
):
    """
    Asserts that a failed `gh cache list` stops the task before any delete,
    carrying the error `gh` reported as a GitHub Actions annotation.
    """
    fp.register(["gh", "cache", "list", fp.any()], returncode=1, stderr="HTTP 403")

    with raises(SystemExit, match="^::error::gh cache list failed, HTTP 403$"):
        prune.Caches.listed().prune()

    assert len(fp.calls) == 1


def test_a_refused_delete_is_neither_counted_nor_freed(
    capsys : CaptureFixture[str],
    entry  : Callable[..., Any],
    fp     : FakeProcess,
    prune  : ModuleType
):
    """
    Asserts that the closing line counts only the deletes GitHub accepted,
    so a refused one frees no bytes.
    """
    fp.register(["gh", "cache", "delete", "1"], returncode=1, stderr="HTTP 404")
    prune.Caches(
        [
            entry(key="uv-Linux-aaa", sizeInBytes=5),
            entry(createdAt="2026-09-02T00:00:00.000Z", id=2, key="uv-Linux-bbb")
        ]
    ).prune()

    assert capsys.readouterr().out.endswith(
        "0 of 1 replaced entries deleted, 0 bytes freed\n"
    )


def test_replaced_keeps_entries_saved_by_different_refs_apart(
    entry : Callable[..., Any],
    prune : ModuleType
):
    """
    Asserts that an entry `main` saved is never replaced by a newer entry
    that another branch saved, even when their keys differ only in the hash
    at the end.
    """
    entries = [
        entry(key="uv-Linux-aaa"),
        entry(
            createdAt = "2026-09-02T00:00:00.000Z",
            id        = 2,
            key       = "uv-Linux-bbb",
            ref       = "refs/heads/14/warm-ci-caches"
        )
    ]

    assert prune.Caches(entries).replaced == []


def test_running_the_task_lists_every_field_and_deletes_only_replaced_entries(
    capsys       : CaptureFixture[str],
    entry        : Callable[..., Any],
    fp           : FakeProcess,
    pytestconfig : Config
):
    """
    Asserts that running the task requests every field `Entry` declares from
    `gh cache list`, deletes only the entry that a newer entry of the same
    generation replaced, and prints how many entries it deleted and how many
    bytes that freed.
    """
    listing = [
        entry(key="uv-Linux-aaa", sizeInBytes=5),
        entry(
            createdAt   = "2026-09-02T00:00:00.000Z",
            id          = 2,
            key         = "uv-Linux-bbb",
            sizeInBytes = 7
        )
    ]
    fp.register(
        ["gh", "cache", "list", fp.any()],
        stdout = dumps(list(map(asdict, listing)))
    )
    fp.register(["gh", "cache", "delete", "1"])
    script = run_path(
        str(pytestconfig.rootpath / ".mise/tasks/gha/prune.py"),
        run_name = "__main__"
    )

    listed, deleted = fp.calls
    fields          = listed[listed.index("--json") + 1].split(",")
    assert set(fields) == set(script["Entry"].__annotations__)
    assert deleted == ["gh", "cache", "delete", "1"]
    assert (
        capsys.readouterr()
              .out.endswith("1 of 1 replaced entries deleted, 5 bytes freed\n")
    )
