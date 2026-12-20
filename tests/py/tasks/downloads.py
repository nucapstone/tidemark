"""
Checks how each checkout locates its browser and repairs a missing revision.
"""

from common.repo import MISE, ROOT
from json        import loads
from os          import environ
from pathlib     import Path
from pytest      import mark
from shutil      import copy
from subprocess  import check_output, run

pytestmark = mark.reads(
    ".mise/mise.lock",
    ".mise/config.toml",
    ".mise/tasks/site/chromium"
)


def downloads(checkout: Path) -> dict[str, Path]:
    """
    Reads the directories the checkout gives each tool.
    """
    settings = loads(
        check_output(
            ["mise", "env", "--json"],
            cwd = checkout,
            env = {**environ, "MISE_TRUSTED_CONFIG_PATHS": str(checkout)}
        )
    )
    return {name: Path(settings[name]) for name in (
        "PLAYWRIGHT_BROWSERS_PATH", "NODE_COMPILE_CACHE"
    )}


def test_chromium_reuses_only_the_expected_healthy_binary(tmp_path: Path):
    """
    Simulates a browser update, a warm cache, and damaged installations.
    """
    executable = tmp_path / "node_modules/.bin/playwright"
    executable.parent.mkdir(parents=True)
    executable.write_text(
        "#!/bin/sh\n"
        'target="$PLAYWRIGHT_BROWSERS_PATH/chromium_headless_shell-$REVISION"\n'
        'case "$*" in\n'
        "  *--dry-run*)\n"
        '    echo "Chrome Headless Shell 1.2.3.4 '
        '(playwright chromium-headless-shell v$REVISION)"\n'
        '    echo "  Install location:   $target"\n'
        '    echo "  Download url:    '
        'https://example.org/chrome-headless-shell-linux64.zip"\n'
        "    exit 0;;\n"
        '  *--force*) echo "$REVISION" >> installs;;\n'
        "  *) exit 1;;\n"
        "esac\n"
        'folder="$target/chrome-headless-shell-linux64"\n'
        'mkdir -p "$folder"\n'
        'touch "$target/INSTALLATION_COMPLETE"\n'
        "printf '%s\\n' '#!/bin/sh' 'test \"$1\" = --version && echo Chromium 1.2.3.4' "
        '> "$folder/chrome-headless-shell"\n'
        'chmod +x "$folder/chrome-headless-shell"\n'
    )
    executable.chmod(0o755)

    def ensure(revision: str):
        run(
            [ROOT / ".mise/tasks/site/chromium"],
            check = True,
            cwd   = tmp_path,
            env   = {
                **environ,
                "REVISION"                 : revision,
                "PLAYWRIGHT_BROWSERS_PATH" : str(tmp_path)
            }
        )

    ensure("1")
    ensure("2")
    ensure("2")
    installs = tmp_path / "installs"
    assert installs.read_text().splitlines() == ["1", "2"]

    target = tmp_path / "chromium_headless_shell-2"
    binary = target / "chrome-headless-shell-linux64/chrome-headless-shell"
    (target / "other").mkdir()
    binary.rename(target / "other" / binary.name)
    ensure("2")
    binary.chmod(0o644)
    ensure("2")
    for stub in ("", "#!/bin/sh\nexit 1\n", "#!/bin/sh\necho Chromium 0.0.0.0\n"):
        binary.write_text(stub)
        ensure("2")
    assert installs.read_text().splitlines() == ["1"] + ["2"] * 6


def test_only_browser_downloads_follow_the_shared_link(tmp_path: Path):
    """
    Checks both standalone and linked browser caches.
    """
    overrides = {
        "BUN_INSTALL_CACHE_DIR", "UV_CACHE_DIR",
        "UV_LINK_MODE", "UV_PROJECT_ENVIRONMENT"
    }
    assert overrides.isdisjoint(MISE["env"])
    shared = tmp_path / "shared"
    shared.mkdir()
    browsers = set()
    for name in ("clone", "another tree"):
        checkout = tmp_path / name
        (checkout / ".mise").mkdir(parents=True)
        for file in ("config.toml", "mise.lock"):
            copy(ROOT / ".mise" / file, checkout / ".mise")
        cache = checkout / ".cache"
        cache.mkdir()
        settings = downloads(checkout)
        browser  = settings["PLAYWRIGHT_BROWSERS_PATH"]
        assert browser.parent == cache / "playwright"
        assert settings["NODE_COMPILE_CACHE"] == cache / "node"
        browser.parent.symlink_to(shared, target_is_directory=True)
        assert downloads(checkout) == settings
        browsers.add(browser.resolve())
    assert len(browsers) == 1
