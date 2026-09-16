#!/usr/bin/env -S uv run --exact --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the label registry, the manifests, and the tasks"
"""
Audits repository invariants no other gate covers, exiting nonzero if any of
them fails.

    parity     Every cross-config pin and shared declaration agrees across
               its homes, the citation file and `LICENSE.md` included, and
               the hatchling build requirement is an exact pin.
    labels     Every label the release-notes categories name exists in the
               registry, every registry label sits in exactly one category,
               every hex is six lowercase hex digits no other label uses, and
               the label table in `CONTRIBUTING.md` mirrors the registry.
    gate       The status check the main-branch ruleset requires is the
               name of the gate job every workflow ends on.
    manifests  No composite action manifest carries a YAML anchor, which
               the runner rejects before any step runs.
    syncs      Every `uv run` a task invokes opens its arguments on
               `--exact --locked`, so no run keeps a package `uv.lock` no
               longer declares.
    tasks      Every task passes `mise tasks validate`, so no alias is shared
               and no dependency names a task that does not exist.

Findings surface as `::error::` annotations naming the divergence or file.
"""

from collections import Counter, defaultdict
from json        import loads as from_json
from pathlib     import Path
from re          import MULTILINE, escape, findall, finditer, fullmatch, search
from subprocess  import run
from tomllib     import loads as from_toml
from yaml        import AnchorToken, safe_load, scan


def action_pins() -> list[tuple[str, str, str]]:
    """
    Returns one parity pair per repeat of a third-party action pin,
    comparing every later home's commit against the first home's.
    """
    homes = defaultdict(list)
    for path in sorted(Path(".github").rglob("*.yml")):
        text = read(path)
        for match in finditer(r"uses\s*:\s*(?!\./)([\w.-]+/[\w./-]+)@(\S+)", text):
            homes[match[1]].append((path, match[2]))

    return [
        (f"{action} in {first} ↔ {home}", pin, repeat)
        for action, [(first, pin), *rest] in sorted(homes.items())
        for home, repeat in rest
    ]


def annotate(message: str, **location):
    """
    Emits a GitHub Actions error annotation, locating it to a file and line
    when `location` is given.
    """
    props = ",".join(f"{key}={value}" for key, value in location.items())
    print(f"::error {props}::{message}" if props else f"::error::{message}")


def badge(svg: str) -> str:
    """
    Returns the `<major>.<minor>` token from the README badge line whose
    link target carries `svg`.
    """
    return extract(
        message = f"no README.md badge line carries {svg!r}",
        pattern = rf"{escape(svg)}.*?(\d+\.\d+)\+",
        text    = read("README.md")
    )


def duplicates(items: list[str]) -> set[str]:
    """
    Returns every value that appears in `items` more than once.
    """
    return {item for item, count in Counter(items).items() if count > 1}


def extract(message: str, pattern: str, text: str) -> str:
    """
    Returns the first capture of `pattern` in `text`, or annotates `message`
    and returns an empty string when nothing matches.
    """
    if match := search(pattern, text):
        return match[1]
    annotate(message)
    return ""


def gate() -> int:
    """
    Reports a required status check in the main-branch ruleset that no
    workflow's gate job carries as its name.
    """
    required = {
        check["context"]
        for rule in from_json(read(".github/rulesets/main.json"))["rules"]
        if rule["type"] == "required_status_checks"
        for check in rule["parameters"]["required_status_checks"]
    }
    gates = {
        jobs["gate"]["name"]
        for path in sorted(Path(".github/workflows").glob("*.yml"))
        if "gate" in (jobs := safe_load(read(path))["jobs"])
    }

    if missing := required - gates:
        annotate(f"main.json requires checks no gate job carries: {sorted(missing)}")
        return 1
    return 0


def labels() -> int:
    """
    Reports every drift between the label registry at `.github/labels.toml`,
    the release-notes categories, and the label table in `CONTRIBUTING.md`,
    covering a category label the registry does not declare, a registry
    label in no category or in more than one, a hex that is malformed or
    shared, and a table row that names or describes a label differently from
    the registry.
    """
    registry = from_toml(read(".github/labels.toml"))["labels"]
    declared = {label["name"] for label in registry}
    named    = [
        label
        for category in safe_load(
            read(".github/release.yml")
        )["changelog"]["categories"]
        for label in category["labels"]
        if label != "*"
    ]
    section = extract(
        message = "CONTRIBUTING.md carries no Picking Up an Issue section",
        pattern = r"(?s)Picking Up an Issue\n(.*?)\n---",
        text    = read("CONTRIBUTING.md")
    )
    mirrored     = dict(findall(r"^\| `([^`]+)` \| ([^|]+?) \|$", section, MULTILINE))
    descriptions = {label["name"]: label["description"] for label in registry}
    hexes        = [label["color"] for label in registry]
    findings     = [
        (set(named) - declared, "release.yml names labels the registry lacks"),
        (declared - set(named), "registry labels in no release.yml category"),
        (duplicates(named), "labels in more than one release.yml category"),
        (
            mirrored.items() ^ descriptions.items(),
            "CONTRIBUTING.md label rows that differ from .github/labels.toml"
        ),
        (
            [color for color in hexes if not fullmatch(r"[0-9a-f]{6}", color)],
            "label colors that are not six lowercase hex digits"
        ),
        (duplicates(hexes), "label colors shared by more than one label")
    ]

    failed = 0
    for found, message in findings:
        if found:
            annotate(f"{message}: {sorted(found)}")
            failed = 1
    return failed


def major_minor(value: str) -> str:
    """
    Returns `<major>.<minor>` from any string carrying a SemVer head.
    """
    return extract(f"cannot parse major.minor from {value!r}", r"(\d+\.\d+)", value)


def manifests() -> int:
    """
    Reports every YAML anchor in a composite action manifest, which the
    runner's manifest parser rejects before any step runs.
    """
    failed = 0
    for path in sorted(Path(".github/actions").glob("*/action.yml")):
        for token in scan(read(path)):
            if isinstance(token, AnchorToken):
                annotate(
                    file    = path,
                    line    = token.start_mark.line + 1,
                    message = "the runner rejects a YAML anchor in an action manifest, "
                    f"so remove {token.value!r}"
                )
                failed = 1
    return failed


def parity() -> int:
    """
    Reports every cross-config pin or shared declaration that has drifted
    from its pair, and a hatchling build requirement that is not an exact
    pin.
    """
    manifest = from_toml(read("pyproject.toml"))
    project  = manifest["project"]
    cited    = safe_load(read("CITATION.cff"))
    notice   = read("LICENSE.md")

    pairs = [
        (
            "README.md Python badge ↔ pyproject.toml requires-python",
            badge("python.svg"),
            major_minor(project["requires-python"])
        ),
        *(
            (f"CITATION.cff {key} ↔ pyproject.toml {key}", cited[key], project[key])
            for key in ("license", "version")
        ),
        (
            "CITATION.cff authors ↔ pyproject.toml authors",
            [
                f"{author['given-names']} {author['family-names']}"
                for author in cited["authors"]
            ],
            [author["name"] for author in project["authors"]]
        ),
        (
            "LICENSE.md title ↔ pyproject.toml license",
            notice.partition("\n")[0],
            f"{project['license']} License"  # SPDX's full name for MIT
        ),
        (
            "LICENSE.md copyright holders ↔ pyproject.toml authors",
            extract(
                message = "LICENSE.md carries no copyright line",
                pattern = r"Copyright \(c\) \d{4} (.+)",
                text    = notice
            ),
            " and ".join(author["name"] for author in project["authors"])
        ),
        *action_pins()
    ]

    failed = 0
    if not any(
        fullmatch(r"hatchling\s*==\s*\S+", requirement)
        for requirement in manifest["build-system"]["requires"]
    ):
        annotate("no build-system requirement pins hatchling exactly")
        failed = 1
    for label, left, right in pairs:
        if left != right:
            annotate(f"parity mismatch in {label}: {left!r} vs {right!r}")
            failed = 1
    return failed


def read(path: str | Path) -> str:
    """
    Returns the text of the file at `path`.
    """
    return Path(path).read_text(encoding="utf-8")


def syncs() -> int:
    """
    Reports every `uv run` a task invokes, in its shebang or its body, whose
    arguments do not open on `--exact --locked`. That covers a run missing
    either flag and a run placing one after the command, where uv passes the
    flag on to that command.
    """
    failed = 0
    for path in filter(Path.is_file, sorted(Path(".mise/tasks").rglob("*"))):
        for number, line in enumerate(read(path).splitlines(), start=1):
            # The anchor keeps the match on an invocation rather than on a
            # mention of one in a docstring or an annotation.
            if fullmatch(r"(?:#!/usr/bin/env -S )?uv run (?!--exact --locked).*", line):
                annotate(
                    file    = path,
                    line    = number,
                    message = "runs uv without --exact --locked as its first arguments"
                )
                failed = 1
    return failed


def tasks() -> int:
    """
    Reports every error `mise tasks validate` finds across the task tree,
    such as an alias two tasks share or a dependency naming a task that does
    not exist.
    """
    report = run(
        ["mise", "tasks", "validate", "--json"],
        capture_output = True,
        text           = True
    )
    if not report.stdout:
        annotate(report.stderr.strip() or "mise tasks validate wrote no report")
        raise SystemExit(1)

    failed = 0
    for issue in from_json(report.stdout)["issues"]:
        message = f"{issue['task']}: {issue['message']}"
        if details := issue.get("details"):
            message = f"{message} ({details})"
        if issue["severity"] == "error":
            annotate(message)
            failed = 1
        else:
            print(f"::warning::{message}")
    return failed


if __name__ == "__main__":

    raise SystemExit(parity() | labels() | gate() | manifests() | syncs() | tasks())
