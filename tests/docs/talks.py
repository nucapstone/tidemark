"""
Pins `Talk`, covering which folders the package holds a talk in, when a talk
needs building, the digest a build records, and the Vite commands it runs.
"""

from common.talks      import building
from pytest            import mark
from pytest_subprocess import FakeProcess

from tidemark.docs.talks import Talk


def test_a_build_hands_vite_the_configuration_the_package_holds():
    """
    Asserts that the Vite configuration a build names is a file the
    repository holds.
    """
    assert Talk(name="1.0").configuration.is_file()


def test_a_build_runs_vite_over_the_talk_into_its_build(fp: FakeProcess, talk: Talk):
    """
    Asserts that a build runs Vite from `docs/` over the talk's folder
    under the package's configuration, into the talk's folder under
    `.cache/presentations/`, and that its ledger counts the files the build
    read.
    """
    building(fp, talk)
    talk.build()

    assert list(map(str, fp.calls[0])) == [
        str(talk.vite),
        "build",
        str(talk.folder),
        "--config",
        str(talk.root / Talk.package / "config" / "vite.config.ts"),
        "--outDir",
        str(talk.root / ".cache" / "presentations" / "1.0")
    ]
    assert talk.ledger.items[0].count == 1


def test_a_build_that_fails_records_no_digest(fp: FakeProcess, talk: Talk):
    """
    Asserts that a build Vite fails records nothing, so the talk still needs
    building, and hands back what Vite printed.
    """
    building(fp, talk, returncode=1)
    built = talk.build()

    assert built.returncode == 1
    assert "a line on standard error" in built.stderr
    assert not (talk.built / "read.sha256").exists()
    assert talk.stale


@mark.parametrize("gone", ["index.html", "read.sha256"])
def test_a_build_missing_a_part_needs_building(fp: FakeProcess, gone: str, talk: Talk):
    """
    Asserts that a build whose page or whose recorded digest has gone needs
    building again, however current the files it read.
    """
    building(fp, talk)
    talk.build()
    (talk.built / gone).unlink()

    assert talk.stale


def test_a_talk_needs_building_until_a_build_records_what_it_read(
    fp   : FakeProcess,
    talk : Talk
):
    """
    Asserts that a talk with no build needs building, that a build which
    succeeds records the digest of what it read, so the talk no longer needs
    it, and that a change to any file it read makes it stale again.
    """
    assert talk.stale
    building(fp, talk)

    assert talk.build().returncode == 0
    assert not talk.stale

    (talk.folder / "index.html").write_text("changed\n", encoding="utf-8")

    assert talk.stale


def test_serving_previews_the_build_and_opens_the_browser(fp: FakeProcess, talk: Talk):
    """
    Asserts that serving runs Vite's preview of the build with `--open` and
    hands back the status it exits with.
    """
    fp.register([str(talk.vite), "preview", fp.any()], returncode=3)

    assert talk.serve() == 3
    assert fp.calls[0][-1] == "--open"


def test_the_digest_reads_a_file_gone_as_empty(fp: FakeProcess, talk: Talk):
    """
    Asserts that a file the last build read and that has gone since counts
    as empty, so its loss changes the digest as emptying it would, and that
    a talk no build has listed holds no digest.
    """
    building(
        fp,
        talk,
        read = ["docs/classroom/presentations/1.0/index.html", "docs/gone.ts"]
    )
    talk.build()
    gone    = talk.root / "docs" / "gone.ts"
    digests = [talk.digest]

    for content in (b"", b"export {}\n"):
        gone.write_bytes(content)
        digests.append(talk.digest)

    assert digests[0] == digests[1] != digests[2]
    assert Talk(name="0.9").digest is None


def test_the_package_holds_a_talk_in_each_folder_holding_a_page(talk: Talk):
    """
    Asserts that every folder of the package holding a page is a talk, in
    order of name, and a folder holding none, such as the stage the talks
    share, is not.
    """
    for folder, page in (("0.9", "index.html"), ("stage", "stage.css")):
        (talk.root / Talk.package / folder).mkdir()
        (talk.root / Talk.package / folder / page).touch()

    assert [named.name for named in Talk.named()] == ["0.9", "1.0"]
