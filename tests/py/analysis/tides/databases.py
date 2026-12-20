"""
Pins the EC2015 tidal database, covering the cut a fetch writes of the
nodes and the elements inside its box and of each kept node's constants, the
digest it checks first, the box around every gauge's reach, the constants
read inside an element and past the mesh's edge, and the names UTide gives
EC2015's constituents.
"""

from gzip    import compress
from hashlib import sha256
from io      import BytesIO
from numpy   import array, deg2rad, exp
from pytest  import MonkeyPatch, approx, raises
from tarfile import TarFile, TarInfo
from types   import SimpleNamespace

from tidemark.analysis.geodesy.exceptions import Unverified
from tidemark.analysis.pipeline.config    import Box
from tidemark.analysis.tides.databases    import Mesh, TidalDatabase, named
from tidemark.sources.services.schemas    import Fetched

BOX = Box(
    east  = -68.5,
    north = 45.0,
    south = 42.0,
    west  = -71.0
)

MESH = """\
a mesh of five nodes, the last outside the box
3 5
1 -70.0 43.0 10.0
2 -69.0 43.0 10.0
3 -70.0 44.0 10.0
4 -69.0 44.0 10.0
5 -60.0 43.0 10.0
1 3 1 2 3
2 3 2 4 3
3 3 2 5 4
"""

CONSTANTS = "2\n0.0001 1.0 0.0 M2\n0.0002 1.0 0.0 M(1)\n5\n" + "".join(
    f"{node}\n{node / 10:.1f} {10 * node:.1f}\n0.0 0.0\n" for node in range(1, 6)
)


def served(body: bytes, monkeypatch: MonkeyPatch):
    """
    Stands in for the server, answering with `body` in one piece.
    """
    monkeypatch.setattr(
        Fetched,
        "answered",
        lambda address, read, stream: read(
            SimpleNamespace(iter_content=lambda size: [body])
        )
    )


def tarred() -> bytes:
    """
    Packs `MESH` and `CONSTANTS` into a tar under the names EC2015's holds,
    each compressed as gzip.
    """
    packed = BytesIO()

    with TarFile(fileobj=packed, mode="w") as archive:
        for name, text in zip(TidalDatabase.members, (MESH, CONSTANTS), strict=True):
            body      = compress(text.encode())
            info      = TarInfo(name)
            info.size = len(body)
            archive.addfile(info, BytesIO(body))

    return packed.getvalue()


def test_a_collapsed_element_and_near_centers_cannot_hide_the_containing_triangle():
    """
    Sixteen collapsed candidates sit closer than the large containing
    element.
    """
    mesh = Mesh(
        constants = array([[0], [30], [60], [99]]),
        corners   = array([[3, 3, 3]] * 16 + [[0, 1, 2]]),
        names     = ("M2",),
        points    = array([[0, 0], [30, 0], [0, 30], [1, 1]]),
        scale     = 1.0
    )
    assert mesh.at(array([1, 40]), array([1, 0])).ravel() == approx([3, 60])


def test_a_fetch_cuts_the_nodes_elements_and_constants_inside_the_box(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that a fetch keeps the four nodes inside the box and the two
    elements whose nodes all fall inside, reads each kept node's constants
    under UTide's names, and keeps the cut a second fetch finds.
    """
    body     = tarred()
    database = TidalDatabase(box=BOX, digest=sha256(body).hexdigest())
    served(body, monkeypatch)

    assert database.fetch()
    assert not database.fetch()

    mesh = database.mesh

    assert mesh.names == ("M2", "NO1")
    assert mesh.corners.tolist() == [[0, 1, 2], [1, 3, 2]]
    assert mesh.constants[:, 0] == approx(
        [node / 10 * exp(1j * deg2rad(10 * node)) for node in range(1, 5)]
    )
    assert database.item.count == 4


def test_a_mesh_read_before_the_fetch_names_the_tides_task(data: object):
    """
    Asserts that reading the mesh of a database the fetch has not cut raises
    naming `data:fetch:tides`, the task that fetches it.
    """
    with raises(FileNotFoundError, match="data:fetch:tides"):
        TidalDatabase(box=BOX).mesh


def test_a_point_inside_an_element_reads_between_its_corners(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that the constants at an element's center are the mean of its
    three corners', that a point off center weighs each corner by its share,
    and that a point past the mesh's edge reads the nearest node's.
    """
    body     = tarred()
    database = TidalDatabase(box=BOX, digest=sha256(body).hexdigest())
    served(body, monkeypatch)
    database.fetch()

    mesh                = database.mesh
    inside, past, aside = mesh.at(
        latitude  = array([43 + 1 / 3, 43.0, 43.2]),
        longitude = array([-70 + 1 / 3, -68.9, -69.4])
    )[:, 0]

    assert inside == approx(mesh.constants[:3, 0].mean())
    assert past == approx(mesh.constants[1, 0])
    assert aside == approx(mesh.constants[:3, 0] @ array([0.2, 0.6, 0.2]))


def test_a_tar_whose_digest_differs_writes_nothing(
    data        : object,
    monkeypatch : MonkeyPatch
):
    """
    Asserts that bytes whose digest differs raise before the directory is
    readied.
    """
    database = TidalDatabase(box=BOX)
    served(b"altered", monkeypatch)

    with raises(Unverified, match=sha256(b"altered").hexdigest()):
        database.fetch()

    assert not database.directory.exists()


def test_each_ec2015_name_reads_as_utide_spells_it():
    """
    Asserts that EC2015's names drop their parentheses and take UTide's
    spelling where the two differ.
    """
    assert [named(name) for name in ("M2", "M(1)", "2MK3", "LAMBDA2", "Mm")] == [
        "M2", "NO1", "MO3", "LDA2", "MM"
    ]


def test_the_box_holds_every_gauge_s_reach():
    """
    Asserts that the box the request cuts to holds every gauge the catalog
    ships.
    """
    box = TidalDatabase.over().box

    assert box.west < -70.7 < -67.0 < box.east
    assert box.south < 43.0 < 44.9 < box.north
