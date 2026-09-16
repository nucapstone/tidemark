#!/usr/bin/env -S uv run --locked
# MISE alias       = "audit"
# MISE description = "Audit the pins, the registries, the gates, and the task tree"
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
    gate       Every workflow ends on a gate job that waits for every other
               job in it, and each gate job's name is the status check the
               main-branch ruleset requires.
    manifests  No composite action manifest carries a YAML anchor, which
               the runner rejects before any step runs.
    summaries  No job other than a gate, and no step inside a composite
               action, writes to the step summary, so a run's summary page
               shows the gate's verdict and nothing else.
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
from yaml        import AnchorToken, safe_dump, safe_load, scan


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
    Reports a workflow that ends on no gate job, a gate job that does
    not wait for every other job in its workflow, and any drift in either
    direction between the status checks the main-branch ruleset requires and
    the names of the gate jobs.
    """
    required = {
        check["context"]
        for rule in from_json(read(".github/rulesets/main.json"))["rules"]
        if rule["type"] == "required_status_checks"
        for check in rule["parameters"]["required_status_checks"]
    }

    failed = 0
    gates  = set()
    for path, jobs in workflows().items():
        if "gate" not in jobs:
            annotate(file=path, message="the workflow ends on no gate job")
            failed = 1
            continue

        declared = jobs["gate"].get("needs", [])
        waits    = {declared} if isinstance(declared, str) else set(declared)
        gates.add(jobs["gate"]["name"])

        if unwatched := jobs.keys() - waits - {"gate"}:
            annotate(
                file    = path,
                message = f"the gate job does not wait for {sorted(unwatched)}"
            )
            failed = 1

    return failed | report(
        findings = [
            (
                required - gates,
                "main.json requires checks that match no gate job's name"
            ),
            (
                gates - required,
                "gate job names that main.json does not require as checks"
            )
        ]
    )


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

    return report(findings)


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
    for path in manifests_at():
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


def manifests_at() -> list[Path]:
    """
    Returns every composite action manifest under `.github/actions/`.
    """
    return sorted(Path(".github/actions").glob("*/action.yml"))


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
        (
            "gha/summarize.py jinja2 pin ↔ uv.lock jinja2 version",
            extract(
                message = "the summarize task pins no jinja2 version",
                pattern = r'jinja2==(\S+?)"',
                text    = read(".mise/tasks/gha/summarize.py")
            ),
            next(
                (
                    package["version"]
                    for package in from_toml(read("uv.lock"))["package"]
                    if package["name"] == "jinja2"
                ),
                ""
            )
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


def report(findings: list[tuple]) -> int:
    """
    Emits an error annotation for each finding whose values are not empty,
    giving the finding's message followed by those values, and returns one
    when any finding had values.
    """
    failed = 0
    for found, message in findings:
        if found:
            annotate(f"{message}: {sorted(found)}")
            failed = 1
    return failed


def summaries() -> int:
    """
    Reports every job other than a gate, and every composite action, that
    writes to the step summary. The runner adds whatever such a step writes
    to the run's summary page, beside the verdict the gate renders.
    """
    writers = [
        (path, f"the {job} job")
        for path, jobs in workflows().items()
        for job, spec in jobs.items()
        if job != "gate" and "GITHUB_STEP_SUMMARY" in safe_dump(spec)
    ] + [
        (path, "the action")
        for path in manifests_at()
        if "GITHUB_STEP_SUMMARY" in read(path)
    ]

    for path, subject in writers:
        annotate(
            file    = path,
            message = f"{subject} writes to the step summary, "
            "which adds a section beside the gate's verdict"
        )
    return 1 if writers else 0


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


def workflows() -> dict[Path, dict]:
    """
    Returns the `jobs` mapping of every workflow, keyed by the path of the
    file it was read from.
    """
    return {
        path: safe_load(read(path))["jobs"]
        for path in sorted(Path(".github/workflows").iterdir())
        if path.suffix in {".yaml", ".yml"}
    }


if __name__ == "__main__":

    raise SystemExit(
        parity() | labels() | gate() | manifests() | summaries() | tasks()
    )
