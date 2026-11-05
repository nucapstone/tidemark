"""
Pins `Origins`, the record of the SWOT parts each shipped table was built
from, covering what a command records reading, the release it records those
parts were rebuilt for, the parts it names back, the part the store lacks or
holds in other bytes, the failure line naming each, and the file the record
is written to and read back from.
"""

from importlib.metadata import version
from pathlib            import Path
from pytest             import mark, param
from typing             import get_args

from tidemark.storage.store import Store
from tidemark.swot.origins  import Command, Origins
from tidemark.swot.schemas  import Subset


def parts(names: tuple[str, ...]) -> tuple[Subset, list[Path]]:
    """
    Writes the manifest of the Expert fetch and a part under each name in
    `names` into its directory, each holding its own name as its bytes.

    Returns:
        The fetch and the path of each part.
    """
    subset = Subset.over()
    subset.directory.mkdir(parents=True)
    (
        Store.manifest(subset.directory)
             .write_text('{"fetch": "expert"}\n', encoding="utf-8")
    )
    paths = [subset.directory / name for name in names]

    for path in paths:
        path.write_bytes(path.name.encode())

    return subset, paths


@mark.usefixtures("data", "recorded")
def test_a_record_names_the_parts_a_command_read_under_their_directory():
    """
    Asserts that a record of what `tidemark schedule` read names each
    part under the directory below `data/swot/` holding it, beside that
    directory's manifest, names nothing for another command, and that a
    record written and read back holds the same parts.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept("schedule", {subset: paths})
    kept.write()

    assert (Origins.folder(subset), kept.named("schedule", subset)) == (
        "l2/expert",
        frozenset({"a.nc", "b.nc"})
    )
    assert kept.schedule["l2/expert"].manifest == '{"fetch": "expert"}\n'
    assert (kept.named("excerpt", subset), Origins.shipped()) == (None, kept)


@mark.parametrize(
    "command, before",
    [
        param("schedule", {}, id="first"),
        param("schedule", {"excerpt": "0.0.1"}, id="keeps-excerpt"),
        param("excerpt", {"schedule": "0.0.1"}, id="keeps-schedule"),
        param("schedule", {"schedule": "0.0.1"}, id="replaces-its-own")
    ]
)
@mark.usefixtures("data", "recorded")
def test_a_rebuild_records_the_version_under_its_own_command_alone(
    command : str,
    before  : dict[str, str]
):
    """
    Asserts that a rebuild records the version the package carries as the
    release its parts were rebuilt for, under its own command, leaving the
    other command's release as it stood, and that a record written and read
    back holds the same releases.
    """
    subset, paths = parts(("a.nc",))
    Origins(releases=frozendict(before)).kept(command, {subset: paths}).write()

    assert Origins.shipped().releases == before | {command: version("tidemark")}


@mark.usefixtures("data", "recorded")
def test_a_record_compares_its_parts_alone_at_a_later_version_than_it_records():
    """
    Asserts that a record naming a release older than the version the
    package carries reports nothing against a store holding every part as
    recorded, for its own command and for every command at once.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins(
        releases = frozendict({"schedule": "0.0.1"}),
        schedule = Origins().kept("schedule", {subset: paths}).schedule
    )

    assert (kept.lacking("schedule"), kept.failures()) == ({}, [])


@mark.usefixtures("recorded")
def test_a_package_shipping_no_record_reads_as_one_naming_no_part():
    """
    Asserts that a package shipping no `parts.json` reads as a record naming
    no part for either command.
    """
    assert Origins.shipped() == Origins()


@mark.parametrize(
    "changed, problem",
    [
        param(None, None, id="intact"),
        param(lambda path: path.unlink(), "is missing", id="missing"),
        param(
            lambda path: path.write_bytes(b"other"),
            "differs from the part recorded",
            id = "changed"
        )
    ]
)
@mark.parametrize("command", get_args(Command.__value__))
@mark.usefixtures("data", "recorded")
def test_a_record_names_each_part_the_store_lacks_or_holds_in_other_bytes(
    changed : object,
    command : Command,
    problem : str | None
):
    """
    Asserts that a record compared with the store names nothing where the
    store holds every part as recorded, and otherwise names the part gone
    from the store or holding other bytes, in a failure line naming the
    fetch that seeds it again, then the command rerun, which records a part
    its source revised.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = Origins().kept(command, {subset: paths})

    if changed is not None:
        changed(paths[1])

    failures = kept.failures(command)

    assert kept.lacking(command) == ({} if problem is None else {paths[1]: problem})
    assert [(failure.problem, failure.remedy) for failure in failures] == (
        []
        if problem is None else
        [(problem, f"mise run data:fetch:swot, then mise run data:{command}")]
    )


@mark.usefixtures("data", "recorded")
def test_a_record_names_what_every_command_lacks_where_none_is_named():
    """
    Asserts that a record asked for the failures of no command in particular
    names the parts every command recorded that the store lacks.
    """
    subset, paths = parts(("a.nc", "b.nc"))
    kept          = (
        Origins().kept("schedule", {subset: paths[:1]})
                 .kept("excerpt", {subset: paths[1:]})
    )
    paths[0].unlink()
    paths[1].unlink()

    assert sorted(failure.problem for failure in kept.failures()) == [
        "is missing", "is missing"
    ]
    assert len(kept.failures("excerpt")) == 1
