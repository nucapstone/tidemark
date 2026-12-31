"""
Pins that the `lock:check` task holds `uv.lock`, the lockfile beside each
task script declaring its own dependencies, and `bun.lock` to the published
advisories as well as to their manifests, holds `.mise/mise.lock` to `mise
lock --check` and to a dry run of `mise lock` that prunes no locked version
and fails to resolve no tool, and holds `docs/public/mise` to the installer
for the pinned `min_version` with delays between retries removed, so a
finding from any of them fails the task and no run changes the lockfile. A
dependency of the site's manifest or the kit's that pins no exact version
fails the task too, named beside its line, as does an advisory `mise audit`
reports against a tool `.mise/config.toml` pins, or a pinned tool it leaves
unchecked, named with its version, and the audit runs with the locked
install off, so no machine's lockfile leaves a tool unresolved. `bun audit`
and the tool audit pass over an advisory `AUDIT_IGNORE` lists only while no
release patches it.

A relock resolves the release of a package older than the window
`pyproject.toml` and `.mise/config.toml` set, rather than the one inside it,
through the real `uv` and `bun` against an index and a registry a loopback
server answers. Each other case runs the task over the scratch copy the
`audited` fixture makes, behind stand-ins for `bun`, `gh`, `mise`, and
`uv`, which write each call they receive to a file, beside the variables
`lock:check` sets on a `mise` call, and answer as the case sets, so no case
touches the checkout's own lockfile and only the `network` case, whose `gh`
reads GitHub's advisory API, reaches the network.
"""

from collections.abc import Callable, Iterator, Sequence
from common.audit    import Copy
from common.repo     import Command, MISE, ROOT
from common.tasks    import Placer
from datetime        import datetime, timedelta, timezone
from fnmatch         import fnmatchcase
from hashlib         import sha256
from http.server     import BaseHTTPRequestHandler, ThreadingHTTPServer
from io              import BytesIO
from json            import dumps
from os              import getuid
from pathlib         import Path
from pwd             import getpwuid
from pytest          import MonkeyPatch, Subtests, fixture, mark, param
from re              import MULTILINE, findall, search
from shlex           import quote
from shutil          import which
from subprocess      import CompletedProcess, check_output, run
from threading       import Thread
from tomllib         import loads
from zipfile         import ZipFile

pytestmark = mark.reads(lists=[".mise/tasks"])

type Calls = Callable[[], list[str]]
# `ADVISORY` is the id a case lists in `AUDIT_IGNORE`.
ADVISORY = "GHSA-fc5q-39xc-vjpf"
# `AUDIT` is the tool audit's call, each tool `.mise/config.toml` pins at its version.
AUDIT = "MISE_LOCKED=0 MISE_LOG_LEVEL=error mise audit --json -C / " + " ".join(
    f"{name}@{pin['version'] if isinstance(pin, dict) else pin}"
    for name, pin in MISE["tools"].items()
)
CHECK = "mise lock --check"
# `GH` is the real `gh`, which the stand-in hands a call to where `LIVE` is set.
GH       = which("gh")
GENERATE = f"mise generate install-script --version {MISE['min_version']}"
INSTALL  = "MISE_LOCKED_SCOPES=project mise install --dry-run --force --locked"
REPORTED = "3.15.2"
LATEST   = "mise latest python@" + REPORTED.rpartition(".")[0]
LOCK     = "MISE_LOG_LEVEL=warn MISE_QUIET=0 mise lock --dry-run --json"
MINIMUM  = "mise config get --file .mise/config.toml min_version"
# `REPORTED` is the Python a case's audit report names, apart from the pin.
# `NEWEST` audits 3.15.3, the release a case names as the newest Python.
NEWEST = "MISE_LOCKED=0 MISE_LOG_LEVEL=error mise audit --json -C / python@3.15.3"
PRUNE  = (
    "which no config declares, so prune it with mise lock, or delete its "
    "section where mise lock keeps it"
)


def checked(copy: Copy) -> CompletedProcess:
    """
    Runs the scratch copy's `lock:check` task from the copy's root.
    """
    return Command.read(copy.root / ".mise/tasks/lock/check").ran(copy.root)


def listing(
    *names   : str,
    lockfile : str           = ".mise/mise.lock",
    new      : Sequence[str] = (),
    old      : Sequence[str] = ("1.0.0",)
) -> str:
    """
    Returns the shell command printing what the dry run of `mise lock` lists
    for each of `names` that `lockfile` locks at `old` where it would lock
    `new` instead.
    """
    entries = [
        {
            "lockfile"     : lockfile,
            "name"         : name,
            "new_versions" : [*new],
            "old_versions" : [*old]
        }
        for name in names
    ]

    return f"echo {quote(dumps(entries))}"


def report(
    *advisories : tuple[str, list[str], list[str]],
    tool        : str           = "python",
    unchecked   : Sequence[str] = (),
    version     : str           = REPORTED
) -> str:
    """
    Returns what `mise audit --json` prints where it finds each of
    `advisories`, an ID, its aliases, and the versions that fix it, against
    `tool` at `version`, and leaves each tool of `unchecked` unchecked.
    """
    return dumps(
        {
            "unchecked"       : [
                {"tool": name, "version": version, "source": {"type": "mise.toml"}}
                for name in unchecked
            ],
            "vulnerabilities" : [
                {
                    "aliases"  : aliases,
                    "fixed"    : fixed,
                    "id"       : advisory,
                    "severity" : None,
                    "summary"  : "An advisory",
                    "tool"     : tool,
                    "url"      : f"https://osv.dev/vulnerability/{advisory}",
                    "version"  : version
                }
                for advisory, aliases, fixed in advisories
            ]
        }
    )


@fixture
def calls(monkeypatch: MonkeyPatch, placed: Placer) -> Calls:
    """
    Puts a stand-in for each of `bun`, `gh`, `mise`, and `uv` ahead of the
    real ones on the path, clears `AUDIT_IGNORE`, and returns a reader of
    the calls they write, one line each.

    Each stand-in writes its name and arguments as one line, each run
    of whitespace squeezed to a space, after whichever of `MISE_LOCKED`,
    `MISE_LOCKED_SCOPES`, `MISE_LOG_LEVEL`, and `MISE_QUIET` the call
    carries. Where its call matches the shell pattern `FAILING` holds, it
    writes the call to standard error and exits 1, running nothing else. On
    the dry run of `mise lock` it runs the shell command `LOCKING` holds,
    from the copy's root, standing for the JSON the dry run prints and
    the log it writes, on the read of `min_version` it prints the version
    `.mise/config.toml` pins, on the audit of the pinned tools it prints
    `AUDITED`, and `AUDIT_ERRORS` to standard error, exiting 1 where it
    names an advisory, on `mise latest` it prints `RELEASED`, the version
    `REPORTED` names unless a case sets another, on any other audit it
    prints `NEWEST_AUDITED`, exiting 1 where it names an advisory, on
    `mise generate install-script` it prints the file `GENERATED` names,
    `docs/public/mise` where it names none, and as `gh` it runs the real
    `gh` where `LIVE` is set and otherwise prints the advisory's GHSA id,
    the path's last segment with `GHSA-` before a CVE id, then `LISTED`,
    the count of packages the advisory lists (1 unless a case sets another),
    then `PATCHED`, which stands for the packages and releases its `--jq`
    filter reads from an advisory.
    """
    carried = ("MISE_LOCKED", "MISE_LOCKED_SCOPES", "MISE_LOG_LEVEL", "MISE_QUIET")
    folder  = placed(
        'call="'
        + "".join(f"${{{variable}:+{variable}=${variable} }}" for variable in carried)
        + '${0##*/} $*"\n'
        "call=$(printf %s \"$call\" | tr -s '[:space:]' ' ')\n"
        'echo "$call" >> "$CALLS"\n'
        '[ -n "$FAILING" ] && case "$call" in '
        '$FAILING) echo "$call" >&2; exit 1 ;; esac\n'
        f'[ "$call" = "{LOCK}" ] && eval "$LOCKING"\n'
        f'[ "$call" = "{MINIMUM}" ] && echo "{MISE['min_version']}"\n'
        f'[ "$call" = "{AUDIT}" ] && printf "%s" "$AUDITED" '
        '&& printf "%s" "$AUDIT_ERRORS" >&2 && case $AUDITED in '
        '*\\"id\\"*) exit 1 ;; esac\n'
        f'case $call in "{AUDIT}") ;; "mise latest "*) echo "$RELEASED" ;; '
        '"MISE_LOCKED=0 MISE_LOG_LEVEL=error mise audit --json -C / "*) '
        'printf "%s" "$NEWEST_AUDITED" && case $NEWEST_AUDITED in '
        '*\\"id\\"*) exit 1 ;; esac ;; esac\n'
        f'[ "$call" = "{GENERATE}" ] && cat "${{GENERATED:-docs/public/mise}}"\n'
        f'[ "${{0##*/}}" = gh ] && [ -n "$LIVE" ] && exec "{GH}" "$@"\n'
        '[ "${0##*/}" = gh ] && for last; do :; done && '
        "id=${last##*[/=]} && case $id in CVE-*) id=GHSA-$id ;; esac && "
        'printf "%s %s %s" "$id" "${LISTED:-1}" "$PATCHED"\n'
        "exit 0\n",
        "bun",
        "gh",
        "mise",
        "uv"
    )
    received = folder / "calls"

    for variable in ("AUDIT_IGNORE", *carried):
        monkeypatch.delenv(variable, raising=False)
    monkeypatch.setenv("AUDITED", report())
    monkeypatch.setenv("CALLS", str(received))
    monkeypatch.setenv("NEWEST_AUDITED", report(version="3.15.3"))
    monkeypatch.setenv("RELEASED", REPORTED)

    return lambda: received.read_text(encoding="utf-8").splitlines()


def test_a_dependency_escaping_its_name_fails_the_task_at_the_first_line(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task names the first line of the manifest where no line
    holds a loose dependency's name as JSON prints it, rather than passing.
    """
    for _ in range(2):
        audited.drift(
            "docs/package.json",
            r'"@types/culori"(\s*): "[^"]+"',
            r'"@types\\/culori"\1: "^4"'
        )
    ran = checked(audited)

    assert (ran.returncode, ran.stderr) == (
        1,
        "docs/package.json:1 declares @types/culori at ^4, "
        "so pin one exact version\n"
    )


def test_a_dependency_split_from_its_version_fails_the_task_naming_its_line(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task names the line holding a loose dependency's name
    where its version sits on the line after.
    """
    audited.drift(
        "docs/package.json",
        r'"culori"(\s*): "[^"]+"',
        r'"culori"\1:\n            "^4"'
    )
    ran         = checked(audited)
    ahead, _, _ = (
        audited.root / "docs/package.json"
    ).read_text(encoding="utf-8").partition('"culori"')

    assert (ran.returncode, ran.stderr) == (
        1,
        f"docs/package.json:{ahead.count("\n") + 1} declares culori at ^4, "
        "so pin one exact version\n"
    )


@mark.parametrize(
    "manifest, package, loose",
    [
        param("docs/kit/package.json", "tailwind-variants", "*", id="kit-direct"),
        param("docs/kit/package.json", "@types/d3-ease", "3.x", id="kit-inline"),
        param("docs/kit/package.json", "@vueuse/core", "~15", id="kit-peer"),
        param("docs/package.json", "culori", "^4", id="site-range"),
        param("docs/package.json", "vue", "latest", id="site-tag"),
        param("docs/package.json", "vitest", "5.0.3 || 6", id="site-union"),
        param("tests/site/package.json", "happy-dom", "^21", id="suite-range")
    ]
)
def test_a_dependency_pinning_no_exact_version_fails_the_task_naming_its_line(
    audited  : Copy,
    calls    : Calls,
    loose    : str,
    manifest : str,
    package  : str
):
    """
    Pins that the task fails before it installs where a dependency of the
    site's manifest or the kit's declares a range or a tag, naming the
    package and its line in that manifest.
    """
    audited.drift(
        manifest,
        rf'"{package}"(\s*): "[^"]+"',
        rf'"{package}"\1: "{loose}"'
    )
    ran         = checked(audited)
    ahead, _, _ = (
        audited.root / manifest
    ).read_text(encoding="utf-8").partition(f'"{loose}"')

    assert ran.returncode == 1
    assert ran.stderr == (
        f"{manifest}:{ahead.count("\n") + 1} declares {package} at {loose}, "
        "so pin one exact version\n"
    )
    assert not any(call.startswith("bun") for call in calls())


@mark.parametrize(
    "file, pattern, replacement, uv, bun, mise",
    [
        param(
            ".mise/config.toml",
            '"259200"',
            '"86400"',
            "P3D",
            "86400",
            "3d",
            id = "a shorter site window"
        ),
        param(
            "pyproject.toml",
            '"P3D"',
            '"P1D"',
            "P1D",
            "259200",
            "3d",
            id = "a shorter uv window"
        ),
        param(
            ".mise/config.toml",
            'minimum_release_age = "3d"',
            'minimum_release_age = "1d"',
            "P3D",
            "259200",
            "1d",
            id = "a shorter mise window"
        )
    ]
)
def test_release_windows_that_differ_fail_the_task_naming_the_three_files(
    audited     : Copy,
    bun         : str,
    file        : str,
    mise        : str,
    pattern     : str,
    replacement : str,
    uv          : str
):
    """
    Pins that the task fails where the windows `pyproject.toml` and
    `.mise/config.toml` set differ, naming both files and the three windows.
    """
    audited.drift(file, pattern, replacement)
    ran = checked(audited)

    assert ran.returncode == 1
    assert ran.stderr == (
        f"pyproject.toml sets exclude-newer at {uv}, and .mise/config.toml sets "
        f"BUN_RELEASE_AGE at {bun} seconds and minimum_release_age at {mise}, "
        "so set all three to three days\n"
    )


def test_a_drifted_installer_fails_the_task_naming_the_command(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Pins that the task fails before `mise lock --check` where
    `docs/public/mise` differs from the installer `mise generate
    install-script` writes for the `min_version` `.mise/config.toml` pins,
    naming the file and the command that rewrites it.
    """
    generated = tmp_path / "generated"
    generated.write_text("#!/usr/bin/env bash\n", encoding="utf-8")
    monkeypatch.setenv("GENERATED", str(generated))
    ran = checked(audited)

    assert ran.returncode == 1
    assert "mise run lock:check -- --write-installer" in ran.stderr
    assert CHECK not in calls()


def test_a_generated_installer_keeps_retries_without_waiting(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Checks that writing and comparing the installer preserve the attempt
    limit and the checksum while removing the delay and its announcement.
    """
    generated = tmp_path / "generated"
    generated.write_text(
        "retry_attempts=4\n"
        "retry_delay=1\n"
        'info "mise: could not download $retry_url, retrying in ${retry_delay}s"\n'
        'sleep "$retry_delay"\n'
        "retry_attempt=$((retry_attempt + 1))\n"
        "retry_delay=$((retry_delay * 2))\n"
        "checksum=abc\n",
        encoding = "utf-8"
    )
    monkeypatch.setenv("GENERATED", str(generated))
    monkeypatch.setenv("usage_write_installer", "true")
    assert checked(audited).returncode == 0
    assert (audited.root / "docs/public/mise").read_text(encoding="utf-8") == (
        "retry_attempts=4\n"
        'info "mise: could not download $retry_url, retrying"\n'
        "retry_attempt=$((retry_attempt + 1))\n"
        "checksum=abc\n"
    )
    monkeypatch.delenv("usage_write_installer")
    assert checked(audited).returncode == 0


def test_a_generated_installer_with_an_unexpected_delay_stops_the_write(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    tmp_path    : Path
):
    """
    Checks that a new delay in the generated script leaves the file intact.
    """
    installer = audited.root / "docs/public/mise"
    before    = installer.read_bytes()
    generated = tmp_path / "generated"
    generated.write_text("sleep 1\n", encoding="utf-8")
    monkeypatch.setenv("GENERATED", str(generated))
    monkeypatch.setenv("usage_write_installer", "true")

    assert checked(audited).returncode == 1
    assert installer.read_bytes() == before


def test_a_loose_dependency_an_override_repeats_is_named_once(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task names a loose dependency at its own line alone where
    `overrides` repeats its package and version, since that table declares
    no dependency.
    """
    for _ in range(2):
        audited.drift("docs/package.json", r'"vue"(\s*): "3[^"]+"', r'"vue"\1: "^3"')
    ran         = checked(audited)
    ahead, _, _ = (
        audited.root / "docs/package.json"
    ).read_text(encoding="utf-8").partition('"^3"')

    assert (ran.returncode, ran.stderr) == (
        1,
        f"docs/package.json:{ahead.count("\n") + 1} declares vue at ^3, "
        "so pin one exact version\n"
    )


def test_a_loose_override_passes_the_task(audited: Copy, calls: Calls):
    """
    Pins that a range in the `overrides` of the site's manifest passes the
    task, since that table declares no dependency.
    """
    audited.drift("docs/package.json", r'"fflate"(\s*): "', r'"fflate"\1: "^')

    assert checked(audited).returncode == 0
    assert calls()[-1] == INSTALL


@mark.parametrize(
    "failing",
    [
        param("bun audit *", id="site"),
        param(AUDIT, id="tools"),
        param(CHECK, id="check"),
        param(GENERATE, id="installer"),
        param(INSTALL, id="install"),
        param(LOCK, id="lock"),
        param("uv lock --check", id="stale"),
        param("uv audit --locked", id="package"),
        param("uv audit --locked --script *", id="script")
    ]
)
def test_a_failing_check_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    failing     : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task exits 1, runs nothing further, and passes on what
    the check wrote to standard error once a check it runs exits 1, which is
    how `uv audit` reports a published advisory against `uv.lock` or a task
    script's lockfile, `bun audit` one against `bun.lock`, `mise audit` a
    pinned tool it could not check, `mise generate install-script` a release
    it could not read, `mise lock --check` a lockfile a locked install would
    reject, the dry run of `mise lock` a lockfile it could not resolve, and
    the locked install a tool the lockfile holds no address for.
    """
    monkeypatch.setenv("FAILING", failing)

    ran  = checked(audited)
    last = calls()[-1]

    assert ran.returncode == 1
    assert fnmatchcase(last, failing)
    assert last in ran.stderr


@mark.parametrize(
    "locking, status, named",
    [
        param("echo '[]'", 0, "", id="unchanged"),
        param(listing("zizmor"), 1, f"locks zizmor 1.0.0, {PRUNE}", id="pruned"),
        param(
            listing("lychee", "zizmor"),
            1,
            f".mise/mise.lock locks lychee 1.0.0, {PRUNE}\n"
            f".mise/mise.lock locks zizmor 1.0.0, {PRUNE}",
            id = "pruned-both"
        ),
        param(
            listing("shfmt", lockfile="mise.local.lock"),
            1,
            f"mise.local.lock locks shfmt 1.0.0, {PRUNE}",
            id = "pruned-local"
        ),
        param(listing("gh", new=["1.1.0"]), 1, f"locks gh 1.0.0, {PRUNE}", id="moved"),
        param(
            listing("gh", new=["1.1.0"], old=["1.1.0", "1.0.0"]),
            1,
            f"locks gh 1.0.0, {PRUNE}",
            id = "stale"
        ),
        param(listing("gh", new=["1.0.0", "1.1.0"]), 0, "", id="added"),
        param(
            "echo 'mise WARN  failed to resolve gh' >&2",
            1,
            "failed to resolve gh",
            id = "unresolved"
        ),
        param(
            "echo 'mise WARN  Failed to resolve tool version list for gh' >&2",
            1,
            "Failed to resolve tool version list for gh",
            id = "unlisted"
        )
    ]
)
@mark.usefixtures("calls")
def test_the_task_leaves_the_lockfile_as_it_found_it(
    audited     : Copy,
    locking     : str,
    monkeypatch : MonkeyPatch,
    named       : str,
    status      : int
):
    """
    Pins that the task fails where the dry run of `mise lock` would prune a
    tool or a version no config declares, naming the lockfile, the tool, the
    version, and the command that prunes it, or reports a tool it failed to
    resolve while exiting 0, leaves a version the lockfile lacks to `mise
    lock --check`, and never writes the lockfile, so its bytes and the time
    it last changed stay as the task found them.
    """
    locked = audited.root / ".mise/mise.lock"
    before = locked.read_bytes(), locked.stat().st_ctime_ns
    monkeypatch.setenv("LOCKING", locking)
    ran = checked(audited)

    assert (ran.returncode, named in ran.stderr) == (status, True)
    assert (locked.read_bytes(), locked.stat().st_ctime_ns) == before


def test_a_patched_advisory_fails_the_task_naming_the_entry_and_release(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    subtests    : Subtests
):
    """
    Pins that the task fails before `bun audit` where an advisory
    `AUDIT_IGNORE` lists names a patched release, naming the entry to delete
    and the release to lift the package to.
    """
    monkeypatch.setenv("AUDIT_IGNORE", ADVISORY)
    monkeypatch.setenv("PATCHED", "picomatch to 4.0.8")
    ran = checked(audited)

    assert ran.returncode == 1
    assert f"A release now patches {ADVISORY}, so delete it" in ran.stderr
    assert "from AUDIT_IGNORE in .mise/config.toml" in ran.stderr
    assert "lift picomatch to 4.0.8" in ran.stderr

    for call in calls():
        with subtests.test(call=call):
            assert not call.startswith("bun audit")


def test_a_tool_a_developer_pins_stays_out_of_the_audit(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task audits each tool `.mise/config.toml` pins at its
    pinned version alone where `mise.local.toml` pins another tool and moves
    a pinned one.
    """
    (audited.root / "mise.local.toml").write_text(
        '[tools]\ngo = "1.22.0"\npython = "3.12.0"\n',
        encoding = "utf-8"
    )

    assert checked(audited).returncode == 0
    assert [call for call in calls() if "mise audit" in call] == [AUDIT]


def test_a_tool_the_audit_could_not_check_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task fails before reading any advisory from GitHub's API
    where `mise audit` exits 1 and writes an error, passing the error on,
    though `AUDIT_IGNORE` accepts every advisory it reports.
    """
    error = "mise ERROR not checked, the version did not resolve: node@99.0.0"
    monkeypatch.setenv("AUDIT_ERRORS", error)
    monkeypatch.setenv("AUDIT_IGNORE", f"CVE-2026-0001 {ADVISORY}")
    monkeypatch.setenv("AUDITED", report(("CVE-2026-0001", [], [])))
    ran = checked(audited)

    assert (ran.returncode, ran.stderr) == (1, f"{error}\n")
    assert not any(call.startswith(("bun audit", "gh ")) for call in calls())


def test_a_tool_the_audit_leaves_unchecked_fails_the_task_naming_it(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task fails before reading any advisory from GitHub's API
    where `mise audit` exits 0 and lists a pinned tool as unchecked, naming
    each such tool and its version.
    """
    monkeypatch.setenv("AUDITED", report(unchecked=["gh", "node"]))
    ran = checked(audited)

    assert (ran.returncode, ran.stderr) == (
        1,
        "mise audit left gh 3.15.2 unchecked, so name gh in .mise/config.toml "
        "through a backend mise audit covers, such as aqua\n"
        "mise audit left node 3.15.2 unchecked, so name node in "
        ".mise/config.toml through a backend mise audit covers, such as aqua\n"
    )
    assert not any(call.startswith(("bun audit", "gh ")) for call in calls())


@mark.parametrize(
    "ignored",
    [
        param([ADVISORY], id="one"),
        param([ADVISORY, "GHSA-0000-0000-0000"], id="two"),
        param([ADVISORY, "CVE-2026-0001"], id="cve")
    ]
)
def test_an_unpatched_advisory_is_ignored(
    audited     : Copy,
    calls       : Calls,
    ignored     : list[str],
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task reads each advisory `AUDIT_IGNORE` lists from
    GitHub's API, a GHSA id through its own path and a CVE id through the
    `cve_id` filter of the advisory list, and, where none lists a patched
    release, passes each to `bun audit` as an `--ignore` by its GHSA id,
    leaving the audit's scope as it stands.
    """
    monkeypatch.setenv("AUDIT_IGNORE", " ".join(ignored))

    assert checked(audited).returncode == 0
    made = calls()
    assert [call.split()[-1] for call in made if call.startswith("gh ")] == [
        f"/advisories?cve_id={advisory}"
        if advisory.startswith("CVE-")
        else f"/advisories/{advisory}"
        for advisory in ignored
    ]
    assert " ".join(
        [
            "bun audit --cwd docs",
            *(
                f"--ignore=GHSA-{advisory}"
                if advisory.startswith("CVE-")
                else f"--ignore={advisory}"
                for advisory in ignored
            )
        ]
    ) in made


def test_an_accepted_tool_advisory_a_release_fixes_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task fails before reading any advisory from GitHub's API
    once an advisory `AUDIT_IGNORE` lists against a pinned tool lists a
    fixed version, naming the entry to delete and the version to lift the
    tool to.
    """
    monkeypatch.setenv("AUDIT_IGNORE", f"{ADVISORY} CVE-2026-0001")
    monkeypatch.setenv("AUDITED", report(("CVE-2026-0001", [], ["3.15.3"])))
    ran = checked(audited)

    assert (ran.returncode, ran.stderr) == (
        1,
        "A release now patches CVE-2026-0001, so delete it from AUDIT_IGNORE in "
        ".mise/config.toml and lift python to 3.15.3\n"
    )
    assert not any(call.startswith(("bun audit", "gh ")) for call in calls())


@mark.parametrize(
    "ignored, advisories, named",
    [
        param(
            ADVISORY,
            [("CVE-2026-0001", [], ["3.15.3"])],
            "python 3.15.2 carries CVE-2026-0001, so lift python to 3.15.3",
            id = "fixed"
        ),
        param(
            ADVISORY,
            [("CVE-2026-0001", [], ["3.15.3", "3.16.1"])],
            "python 3.15.2 carries CVE-2026-0001, so lift python to 3.15.3 or 3.16.1",
            id = "fixed-twice"
        ),
        param(
            ADVISORY,
            [("CVE-2026-0001", [], [])],
            "python 3.15.2 carries CVE-2026-0001, for which mise audit names no fixed "
            "release, so lift python to a release the audit no longer names it "
            "against, or list it in AUDIT_IGNORE in .mise/config.toml with its reason",
            id = "unfixed"
        ),
        param(
            ADVISORY,
            [("CVE-2026-0001", [], ["3.15.3"]), ("CVE-2026-0002", [], ["3.15.4"])],
            "python 3.15.2 carries CVE-2026-0001, so lift python to 3.15.3\n"
            "python 3.15.2 carries CVE-2026-0002, so lift python to 3.15.4",
            id = "two"
        ),
        param(
            f"{ADVISORY} CVE-2026-0002",
            [("CVE-2026-0001", [], ["3.15.3"]), ("CVE-2026-0002", [], [])],
            "python 3.15.2 carries CVE-2026-0001, so lift python to 3.15.3",
            id = "beside-accepted"
        ),
        param(
            f"{ADVISORY} PYSEC-2026-1",
            [("CVE-2026-0001", ["PYSEC-2026-1"], ["3.15.3"])],
            "A release now patches PYSEC-2026-1, so delete it from AUDIT_IGNORE in "
            ".mise/config.toml and lift python to 3.15.3",
            id = "accepted-alias-fixed"
        )
    ]
)
def test_an_advisory_against_a_pinned_tool_fails_the_task_naming_it(
    advisories  : list[tuple[str, list[str], list[str]]],
    audited     : Copy,
    calls       : Calls,
    ignored     : str,
    monkeypatch : MonkeyPatch,
    named       : str
):
    """
    Pins that the task fails before reading any advisory from GitHub's API
    on an advisory `mise audit` reports against a tool `.mise/config.toml`
    pins and `AUDIT_IGNORE` does not list, naming the tool, its version,
    the advisory, and each version that fixes it, or lists by an alias once
    a release fixes it, naming the alias as the entry to delete, and names
    none `AUDIT_IGNORE` lists while no release fixes it.
    """
    monkeypatch.setenv("AUDIT_IGNORE", ignored)
    monkeypatch.setenv("AUDITED", report(*advisories))
    ran = checked(audited)

    assert (ran.returncode, ran.stderr) == (1, f"{named}\n")
    assert not any(call.startswith(("bun audit", "gh ")) for call in calls())


@mark.parametrize(
    "entry, aliases",
    [
        param("CVE-2026-0001", [], id="id"),
        param("PYSEC-2026-1", ["PYSEC-2026-1"], id="alias")
    ]
)
def test_an_accepted_tool_advisory_holds_while_no_release_fixes_it(
    aliases     : list[str],
    audited     : Copy,
    calls       : Calls,
    entry       : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task passes an advisory `mise audit` reports against a
    pinned tool where `AUDIT_IGNORE` lists its ID or an alias and it lists
    no fixed version, reading only the other entries from GitHub's API and
    passing only those to `bun audit`, and reads the newest release in the
    pinned series but audits it no further where that release is the one
    pinned.
    """
    monkeypatch.setenv("AUDIT_IGNORE", f"{entry} {ADVISORY}")
    monkeypatch.setenv("AUDITED", report(("CVE-2026-0001", aliases, [])))

    assert checked(audited).returncode == 0
    made = calls()
    assert [
        call.split()[-1] for call in made if call.startswith(("bun audit", "gh "))
    ] == [f"/advisories/{ADVISORY}", f"--ignore={ADVISORY}"]
    assert [call for call in made if "mise latest" in call or "mise audit" in call] == [
        AUDIT, LATEST
    ]


@mark.parametrize(
    "entry, newest, status, named",
    [
        param(
            "CVE-2026-0001",
            [("CVE-2026-0001", [], [])],
            0,
            "",
            id = "carried"
        ),
        param(
            "PYSEC-2026-1",
            [("CVE-2026-0001", ["PYSEC-2026-1"], [])],
            0,
            "",
            id = "carried-alias"
        ),
        param(
            "CVE-2026-0001",
            [("CVE-2026-0002", [], [])],
            1,
            "A release now patches CVE-2026-0001, so delete it from AUDIT_IGNORE in "
            ".mise/config.toml and lift python to 3.15.3\n",
            id = "dropped"
        ),
        param(
            "PYSEC-2026-1",
            [],
            1,
            "A release now patches PYSEC-2026-1, so delete it from AUDIT_IGNORE in "
            ".mise/config.toml and lift python to 3.15.3\n",
            id = "dropped-alias"
        )
    ]
)
def test_an_accepted_tool_advisory_expires_once_the_newest_release_drops_it(
    audited     : Copy,
    calls       : Calls,
    entry       : str,
    monkeypatch : MonkeyPatch,
    named       : str,
    newest      : list[tuple[str, list[str], list[str]]],
    status      : int
):
    """
    Pins that where `AUDIT_IGNORE` lists, by its ID or an alias, an advisory
    `mise audit` reports against a pinned tool with no fixed version,
    the task audits the newest release in the pinned series from outside
    the checkout, whose lockfile holds no other release, passes while
    that release still carries the advisory, and fails before reading any
    advisory from GitHub's API once it does not, naming the entry to delete
    and that release.
    """
    monkeypatch.setenv("AUDIT_IGNORE", f"{entry} {ADVISORY}")
    monkeypatch.setenv(
        "AUDITED",
        report(("CVE-2026-0001", [] if entry.startswith("CVE") else [entry], []))
    )
    monkeypatch.setenv("NEWEST_AUDITED", report(*newest, version="3.15.3"))
    monkeypatch.setenv("RELEASED", "3.15.3")
    ran  = checked(audited)
    made = calls()

    assert (ran.returncode, ran.stderr) == (status, named)
    assert [call for call in made if "mise latest" in call or "mise audit" in call] == [
        AUDIT, LATEST, NEWEST
    ]
    assert any(call.startswith("gh ") for call in made) == (status == 0)


def test_an_advisory_listing_no_package_fails_the_task_naming_it(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    subtests    : Subtests
):
    """
    Pins that the task fails before `bun audit` where an advisory
    `AUDIT_IGNORE` lists names no package, since no release can patch it,
    naming the entry.
    """
    monkeypatch.setenv("AUDIT_IGNORE", "CVE-2026-0001")
    monkeypatch.setenv("LISTED", "0")
    ran = checked(audited)

    assert ran.returncode == 1
    assert "CVE-2026-0001, which AUDIT_IGNORE lists" in ran.stderr
    assert "lists no package" in ran.stderr

    for call in calls():
        with subtests.test(call=call):
            assert not call.startswith("bun audit")


@mark.parametrize(
    "failing",
    [param("mise latest *", id="latest"), param(NEWEST, id="newest")]
)
def test_a_newest_release_the_task_could_not_read_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    failing     : str,
    monkeypatch : MonkeyPatch
):
    """
    Pins that the task fails before reading any advisory from GitHub's API,
    passing the error on, where `mise latest` cannot name the newest release
    in the series of a tool an accepted advisory is reported against, or the
    audit of that release writes an error.
    """
    monkeypatch.setenv("AUDIT_IGNORE", f"CVE-2026-0001 {ADVISORY}")
    monkeypatch.setenv("AUDITED", report(("CVE-2026-0001", [], [])))
    monkeypatch.setenv("FAILING", failing)
    monkeypatch.setenv("RELEASED", "3.15.3")
    ran  = checked(audited)
    made = calls()

    assert ran.returncode == 1
    assert fnmatchcase(made[-1], failing)
    assert made[-1] in ran.stderr


def test_an_unread_advisory_fails_the_task(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    subtests    : Subtests
):
    """
    Pins that the task fails before `bun audit` where GitHub's API refuses
    or cannot be reached for an advisory `AUDIT_IGNORE` lists, rather than
    ignoring an advisory it could not read, naming that advisory.
    """
    monkeypatch.setenv("AUDIT_IGNORE", ADVISORY)
    monkeypatch.setenv("FAILING", "gh *")
    ran = checked(audited)

    assert ran.returncode == 1
    assert f"Could not read {ADVISORY}, which AUDIT_IGNORE lists" in ran.stderr

    for call in calls():
        with subtests.test(call=call):
            assert not call.startswith("bun audit")


def test_each_loose_dependency_is_named_across_both_manifests(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task names every dependency that pins no exact version,
    the kit's beside the site's, rather than the first it reads.
    """
    loose = [
        ("docs/kit/package.json", "d3-ease"),
        ("docs/package.json", "culori"),
        ("docs/package.json", "vitest")
    ]
    for manifest, package in loose:
        audited.drift(manifest, rf'"{package}"(\s*): "', rf'"{package}"\1: "^')

    assert findall(
        r"^(\S+?):\d+ declares (\S+) at \^",
        checked(audited).stderr,
        MULTILINE
    ) == loose
    assert not any(call.startswith("bun") for call in calls())


@mark.network
@mark.parametrize(
    ("advisory", "status", "lifted", "ignored"),
    [
        param("GHSA-952p-6rrq-rcjv", 1, "lift micromatch to 4.0.8", "", id="patched"),
        param(ADVISORY, 0, "lift", ADVISORY, id="unpatched"),
        param("CVE-2024-4067", 1, "lift micromatch to 4.0.8", "", id="patched-cve"),
        param("CVE-2026-112366", 0, "lift", ADVISORY, id="unpatched-cve"),
        param("CVE-2026-124249", 1, "lists no package", "", id="no-package"),
        param("CVE-2000-0000", 1, "Could not read CVE-2000-0000", "", id="unknown-cve")
    ]
)
def test_the_task_reads_each_advisory_from_github(
    advisory    : str,
    audited     : Copy,
    calls       : Calls,
    ignored     : str,
    lifted      : str,
    monkeypatch : MonkeyPatch,
    status      : int
):
    """
    Asserts that the task's `--jq` filter, run through the real `gh`
    under the login the account running the suite keeps in `gh`'s default
    configuration directory, fails the task naming the release that patches
    a patched advisory, read by its GHSA id or its CVE id, passes an
    unpatched one to `bun audit` as an `--ignore` by its GHSA id, fails the
    task naming an advisory that lists no package, and fails the task naming
    a CVE id that matches no advisory.
    """
    monkeypatch.setenv("AUDIT_IGNORE", advisory)
    monkeypatch.setenv(
        "GH_CONFIG_DIR",
        str(Path(getpwuid(getuid()).pw_dir) / ".config/gh")
    )
    monkeypatch.setenv("LIVE", "1")
    ran = checked(audited)

    assert ran.returncode == status
    assert (lifted in ran.stderr) == (status == 1)
    assert (f"bun audit --cwd docs --ignore={ignored}" in calls()) == (status == 0)


@mark.parametrize(
    "tool, version, series, newest",
    [
        param("python", "3.15.2", "python@3.15", "3.15.3", id="python-minor"),
        param("node", "22.12.0", "node@22", "22.13.1", id="node-major"),
        param("bun", "1.3.4", "bun@1", "1.4.4", id="bun-major"),
        param("uv", "0.9.8", "uv@0", "0.13.8", id="uv-major")
    ]
)
def test_the_newest_release_is_read_in_the_series_of_the_tool_reported(
    audited     : Copy,
    calls       : Calls,
    monkeypatch : MonkeyPatch,
    newest      : str,
    series      : str,
    tool        : str,
    version     : str
):
    """
    Pins that the task reads the newest release in the series of the tool
    `mise audit` reports an accepted advisory against, the minor series for
    Python and the major line for Node, Bun, and uv, auditing that tool at
    that release and naming both once it no longer carries the advisory.
    """
    monkeypatch.setenv("AUDIT_IGNORE", f"CVE-2026-0001 {ADVISORY}")
    monkeypatch.setenv(
        "AUDITED",
        report(("CVE-2026-0001", [], []), tool=tool, version=version)
    )
    monkeypatch.setenv("RELEASED", newest)
    ran  = checked(audited)
    made = calls()

    assert (ran.returncode, ran.stderr) == (
        1,
        "A release now patches CVE-2026-0001, so delete it from AUDIT_IGNORE in "
        f".mise/config.toml and lift {tool} to {newest}\n"
    )
    assert [call for call in made if "mise latest" in call or "mise audit" in call] == [
        AUDIT,
        f"mise latest {series}",
        f"MISE_LOCKED=0 MISE_LOG_LEVEL=error mise audit --json -C / {tool}@{newest}"
    ]


@mark.parametrize("status", [param(1, id="no-scripts"), param(2, id="read-error")])
def test_only_an_empty_search_can_skip_script_audits(
    audited : Copy,
    calls   : Calls,
    placed  : Placer,
    status  : int
):
    """
    Checks that an empty search continues to the remaining lockfiles, while
    a search error fails the task.
    """
    placed(f"exit {status}\n", "rg")

    assert (checked(audited).returncode == 0) == (status == 1)
    assert not any("--script" in call for call in calls())
    assert (INSTALL in calls()) == (status == 1)


def test_the_task_reads_each_lockfile_against_its_manifest_and_the_advisories(
    audited : Copy,
    calls   : Calls
):
    """
    Pins that the task opens on `uv lock --check` and `uv audit --locked`
    over `uv.lock`, runs it over the lockfile of each task script declaring
    its own dependencies, checks `bun.lock` against the site's manifest,
    audits each tool `.mise/config.toml` pins, runs `bun audit` over the
    site's lockfile, generates the installer for the pinned `min_version`,
    checks `.mise/mise.lock`, runs a dry run of `mise lock` at the level
    that prints a failed resolution, and closes on a locked install of the
    tools the project pins. The case reads the scripts it expects from the
    tracked task files, leaving out the bytecode a run writes beside them.
    """
    tracked = check_output(
        ["git", "ls-files", ".mise/tasks"],
        cwd  = ROOT,
        text = True
    ).splitlines()
    scripts = [
        script for script in tracked
        if search(
            "^# /// script",
            (audited.root / script).read_text(encoding="utf-8"),
            MULTILINE
        )
    ]

    assert checked(audited).returncode == 0
    made = calls()
    assert (made[0], made[-1]) == ("uv lock --check", INSTALL)
    assert sorted(made) == sorted(
        [
            "bun audit --cwd docs",
            (
                "bun install --cwd docs --minimum-release-age=259200 --dry-run "
                "--frozen-lockfile"
            ),
            AUDIT,
            CHECK,
            GENERATE,
            INSTALL,
            LOCK,
            MINIMUM,
            "uv lock --check",
            "uv audit --locked",
            *(f"uv audit --locked --script {script}" for script in scripts)
        ]
    )


def wheel(version: str) -> bytes:
    """
    Returns a wheel of the package `registry` serves at `version`.
    """
    info    = f"pkg-{version}.dist-info"
    content = BytesIO()

    with ZipFile(content, "w") as archive:
        archive.writestr(
            f"{info}/METADATA",
            f"Metadata-Version: 2.1\nName: pkg\nVersion: {version}\n"
        )
        archive.writestr(
            f"{info}/WHEEL",
            "Wheel-Version: 1.0\nGenerator: test\nRoot-Is-Purelib: true\n"
            "Tag: py3-none-any\n"
        )
        archive.writestr(f"{info}/RECORD", "")

    return content.getvalue()


@fixture
def registry() -> Iterator[str]:
    """
    Serves the package `pkg` at a ten-day-old and a one-day-old release
    from a local server, as a PEP 691 JSON index carrying each file's
    `upload-time` under `/simple/pkg/` and as an npm registry document
    carrying each release's `time` under `/pkg`, yielding the server's
    address.
    """
    ages   = {"1.0.0": 10, "2.0.0": 1}
    wheels = {version: wheel(version) for version in ages}
    now    = datetime.now(timezone.utc)
    stamps = {
        version: (now - timedelta(days=days)).isoformat()
        for version, days in ages.items()
    }

    class Handler(BaseHTTPRequestHandler):

        def answer(self, *, head: bool):
            address = f"http://127.0.0.1:{self.server.server_port}"

            if self.path == "/simple/pkg/":
                body = dumps(
                    {
                        "name"  : "pkg",
                        "meta"  : {"api-version": "1.1"},
                        "files" : [
                            {
                                "filename"    : f"pkg-{version}-py3-none-any.whl",
                                "hashes"      : {"sha256": sha256(content).hexdigest()},
                                "upload-time" : stamps[version],
                                "url"         : f"{address}/files/{version}.whl"
                            }
                            for version, content in wheels.items()
                        ]
                    }
                ).encode()
            elif self.path == "/pkg":
                body = dumps(
                    {
                        "name"      : "pkg",
                        "time"      : stamps,
                        "dist-tags" : {"latest": "2.0.0"},
                        "versions"  : {
                            version: {
                                "name"    : "pkg",
                                "version" : version,
                                "dist"    : {"tarball": f"{address}/pkg-{version}.tgz"}
                            }
                            for version in wheels
                        }
                    }
                ).encode()
            elif self.path.startswith("/files/"):
                body = wheels[self.path.removeprefix("/files/").removesuffix(".whl")]
            else:
                self.send_error(404)
                return

            self.send_response(200)
            if self.path == "/simple/pkg/":
                self.send_header(
                    "Content-Type",
                    "application/vnd.pypi.simple.v1+json"
                )
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            if not head:
                self.wfile.write(body)

        def do_GET(self):
            self.answer(head=False)

        def do_HEAD(self):
            self.answer(head=True)

        def log_message(self, *arguments):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    Thread(daemon=True, target=server.serve_forever).start()
    try:
        yield f"http://127.0.0.1:{server.server_port}"
    finally:
        server.shutdown()
        server.server_close()


@mark.enable_socket
def test_a_relock_resolves_the_release_older_than_the_window_for_uv_and_bun(
    registry : str,
    tmp_path : Path
):
    """
    Pins that the resolvers `relock` runs, given the window `pyproject.toml`
    and `.mise/config.toml` set, lock a package served at one release older
    than the window and one inside it at the older release, in `uv.lock` and
    in `bun.lock` alike.
    """
    window = loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))[
        "tool"
    ]["uv"]["exclude-newer"]
    age = loads((ROOT / ".mise/config.toml").read_text(encoding="utf-8"))[
        "env"
    ]["BUN_RELEASE_AGE"]
    (tmp_path / "uv").mkdir()
    (tmp_path / "bun").mkdir()
    (tmp_path / "uv/pyproject.toml").write_text(
        '[project]\nname = "demo"\nversion = "0"\n'
        'requires-python = ">=3.10"\ndependencies = ["pkg"]\n'
        f'[tool.uv]\nexclude-newer = "{window}"\n'
        f'index-url = "{registry}/simple"\n',
        encoding = "utf-8"
    )
    (tmp_path / "bun/package.json").write_text(
        '{"name": "demo", "dependencies": {"pkg": "*"}}',
        encoding = "utf-8"
    )
    run(
        [which("uv"), "lock", "--no-locked", "--no-cache"],
        check = True,
        cwd   = tmp_path / "uv"
    )
    run(
        [
            which("bun"),
            "install", "--lockfile-only", "--no-cache",
            f"--minimum-release-age={age}",
            f"--registry={registry}/"
        ],
        check = True,
        cwd   = tmp_path / "bun"
    )

    assert 'name = "pkg"\nversion = "1.0.0"' in (
        tmp_path / "uv/uv.lock"
    ).read_text(encoding="utf-8")
    assert '"pkg": ["pkg@1.0.0",' in (
        tmp_path / "bun/bun.lock"
    ).read_text(encoding="utf-8")
