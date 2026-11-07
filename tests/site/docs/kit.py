"""
Pins `Kit`, covering which entries of the design kit it reads a declaration
for, the table `docs:render` writes from them into `docs-site.md`, and the
sources it writes into the catalog page.
"""

from json    import dumps, loads
from pathlib import Path
from pytest  import fixture, mark, param

from tidemark.site.docs.kit     import Kit
from tidemark.site.docs.outputs import Table


@fixture(scope="module")
def kit() -> Kit:
    """
    Reads the kit's own declarations once for every case.
    """
    return Kit.read()


def test_the_kit_reads_a_declaration_for_every_entry_its_manifest_exports(kit: Kit):
    """
    Asserts the entries read are the folders whose `index.ts` the kit's
    `package.json` exports, so an entry with no declaration beside its code
    reads as missing.
    """
    exports = loads((Kit.root / "package.json").read_text(encoding="utf-8"))["exports"]

    assert list(kit.entries) == sorted(
        Path(target).parent.name for target in exports.values() if target.endswith(
            "/index.ts"
        )
    )


def test_the_sources_name_each_file_once_above_its_include(kit: Kit):
    """
    Asserts the catalog page's region carries every file a piece declares
    once, in the order `pieces` pairs them, each line naming the file above
    the include VitePress sets it through.
    """
    files = list(
        dict.fromkeys(
            f"{folder}/{source}"
            for folder, piece in kit.pieces
            for source in piece.sources
        )
    )

    assert kit.sources.split("\n\n")[1::2] == [f"<<< @/../kit/{path}" for path in files]
    assert [path for path in files if not (Kit.root / path).is_file()] == []


@mark.parametrize(
    "declared, cells",
    [
        param(
            {
                "replaces" : "A toggled class.",
                "use"      : "A reader turns one thing on.",
                "exports"  : ["Switch"]
            },
            ["`Switch`", "A reader turns one thing on", "A toggled class"],
            id = "one-export"
        ),
        param(
            {
                "replaces" : "A bar | a label.",
                "use"      : "A value's reach.",
                "exports"  : ["Meter", "WIDEST"]
            },
            ["`Meter`, `WIDEST`", "A value's reach", r"A bar \| a label"],
            id = "two-exports-and-a-pipe"
        )
    ]
)
def test_a_row_names_the_exports_and_writes_each_description_as_one_cell(
    tmp_path : Path,
    declared : dict[str, object],
    cells    : list[str]
):
    """
    Asserts a piece's row lists its exports as code and writes its use
    and what it replaces without their closing periods and with each pipe
    escaped, reading the declaration from the folder `read` is given.
    """
    piece = {
        "key"      : "switch",
        "name"     : "Switch",
        "examples" : [],
        "sources"  : ["switch.tsx"]
    } | declared
    entry = tmp_path / "controls"
    entry.mkdir()
    (entry / "pieces.json").write_text(
        dumps({"name": "Controls", "says": "", "pieces": [piece]}),
        encoding = "utf-8"
    )

    assert Table.read(Kit.read(tmp_path).table).rows == [[
        "Switch", "`@tidemark/kit/controls`",
        *cells
    ]]


def test_the_table_sets_one_row_per_piece_beside_the_entry_it_is_reached_through(
    kit: Kit
):
    """
    Asserts the table writes a row for every piece, in the order `pieces`
    pairs them, each naming its entry's module path.
    """
    assert [(row[0], row[1]) for row in Table.read(kit.table).rows] == [
        (piece.name, f"`@tidemark/kit/{folder}`") for folder, piece in kit.pieces
    ]
