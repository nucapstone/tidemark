"""
Pins the startup entry point the package installs, covering the file `site`
reads it from, the global mode and the filter it sets in every interpreter
the environment starts, Hamilton's autoload it turns off, and which modules'
imports the filter lets load lazily.
"""

from common.interpreters import started
from importlib           import reload
from importlib.metadata  import distribution
from os      import environ
from pkgutil import resolve_name
from pytest  import MonkeyPatch, mark, param
from sys     import get_lazy_imports, get_lazy_imports_filter, stdlib_module_names

from tidemark.startup         import imports
from tidemark.startup.imports import PACKAGES, lazily


def test_start_sets_the_mode_the_filter_and_the_autoload_where_it_runs(
    monkeypatch: MonkeyPatch
):
    """
    Asserts that `start`, run once its module loads again in this
    interpreter, makes every import potentially lazy behind that module's
    own `lazily` and turns Hamilton's autoload off. `site` loads the module
    before coverage starts, so loading it again here is what measures it.
    """
    monkeypatch.delenv("HAMILTON_AUTOLOAD_EXTENSIONS", raising=False)
    reloaded = reload(imports)
    reloaded.start()

    assert (
        get_lazy_imports(),
        get_lazy_imports_filter(),
        environ["HAMILTON_AUTOLOAD_EXTENSIONS"]
    ) == ("all", reloaded.lazily, "0")


@mark.parametrize(
    ("flags", "expected"),
    [
        param(
            (),
            ["all", "lazily", "0"],
            id = "every-interpreter-the-environment-starts"
        ),
        param(("-S",), ["normal", "None", "None"], id="one-started-without-site")
    ]
)
def test_an_interpreter_starts_under_the_mode_the_entry_point_sets(
    expected : list[str],
    flags    : tuple[str, ...]
):
    """
    Asserts that an interpreter of the environment, started from an empty
    environment, begins with every import potentially lazy behind `lazily`
    and with Hamilton's autoload off, whereas `-S`, which skips `site`,
    leaves the mode Python starts in.
    """
    printed = started(
        "import os, sys; filtered = sys.get_lazy_imports_filter(); print("
        "sys.get_lazy_imports(), filtered and filtered.__qualname__, "
        "os.environ.get('HAMILTON_AUTOLOAD_EXTENSIONS'))",
        *flags,
        env = {}
    )

    assert printed.stdout.split() == expected


@mark.parametrize(
    ("importer", "lazy"),
    [
        *(
            param(f"{package}.module", True, id=package)
            for package in sorted(PACKAGES - stdlib_module_names)
        ),
        param("json.decoder", True, id="the-standard-library"),
        param("tidemarks", False, id="a-name-the-package-s-prefixes"),
        param("pandas.core.base", False, id="pandas"),
        param("_pytest.pathlib", False, id="pytest"),
        param(None, False, id="outside-a-module")
    ]
)
def test_the_filter_lets_only_the_named_packages_import_lazily(
    importer : str | None,
    lazy     : bool
):
    """
    Asserts that an import made in a module of the package, the hooks,
    the draft lint, the libraries every command's interface loads, or the
    standard library may load lazily, while an import any other module
    makes, or one made outside a module, loads as it runs.
    """
    assert lazily(importer, "polars", None) is lazy


def test_the_installed_start_file_names_the_entry_point():
    """
    Asserts that the distribution installs `tidemark.start` in its
    `site-packages`, naming one entry point, which resolves to `start`.
    """
    text = distribution("tidemark").locate_file("tidemark.start").read_text()

    assert resolve_name(text.strip(), strict=True) is imports.start
