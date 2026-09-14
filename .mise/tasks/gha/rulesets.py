#!/usr/bin/env -S uv run --locked
# MISE description = "Apply the rulesets and the merge settings to the repository"
"""
Creates or updates every ruleset `.github/rulesets/*.json` declares on the
repository `gh` resolves, from `GH_REPO` when it is set and from the working
tree otherwise, and sets the merge and Actions settings the rulesets leave
to the repository itself.

A ruleset is matched to a live one by name, updated in place through `PUT`
when it exists and created through `POST` otherwise. The merge settings
allow the squash merge alone, delete the head branch on merge, and title the
squash commit from the pull request, and the Actions settings require every
action to be pinned to a commit and give a workflow token read access alone.
"""

from json       import dumps, loads as from_json
from pathlib    import Path
from subprocess import run


def configure(fields: dict[str, str], method: str, path: str):
    """
    Sends `fields` to the `path` endpoint with the `method` verb, one `-F`
    pair per field.
    """
    gh(
        "api",
        path,
        "-X",
        method,
        *[arg for key, value in fields.items() for arg in ("-F", f"{key}={value}")]
    )


def gh(*args: str, body: dict | None = None) -> str:
    """
    Runs `gh` with `args`, sending `body` as JSON on stdin when given, and
    returns its stdout.
    """
    call = run(
        ["gh", *args, *(["--input", "-"] if body else [])],
        capture_output = True,
        check          = True,
        input          = dumps(body) if body else None,
        text           = True
    )
    return call.stdout


if __name__ == "__main__":

    live = {
        ruleset["name"]: ruleset["id"]
        for ruleset in from_json(gh("api", "repos/{owner}/{repo}/rulesets"))
    }

    for path in sorted(Path(".github/rulesets").glob("*.json")):
        ruleset = from_json(path.read_text(encoding="utf-8"))

        if (existing := live.get(ruleset["name"])) is not None:
            gh(
                "api",
                f"repos/{{owner}}/{{repo}}/rulesets/{existing}",
                "-X",
                "PUT",
                body = ruleset
            )
            print(f"updated {ruleset['name']!r} from {path}")
        else:
            gh("api", "repos/{owner}/{repo}/rulesets", "-X", "POST", body=ruleset)
            print(f"created {ruleset['name']!r} from {path}")

    gh(
        "repo",
        "edit",
        "--delete-branch-on-merge",
        "--enable-merge-commit=false",
        "--enable-rebase-merge=false",
        "--enable-squash-merge"
    )
    configure(
        fields = {
            "allow_update_branch"         : "true",
            "squash_merge_commit_message" : "PR_BODY",
            "squash_merge_commit_title"   : "PR_TITLE"
        },
        method = "PATCH",
        path   = "repos/{owner}/{repo}"
    )
    configure(
        fields = {
            "allowed_actions"      : "all",
            "enabled"              : "true",
            "sha_pinning_required" : "true"
        },
        method = "PUT",
        path   = "repos/{owner}/{repo}/actions/permissions"
    )
    configure(
        fields = {
            "can_approve_pull_request_reviews" : "false",
            "default_workflow_permissions"     : "read"
        },
        method = "PUT",
        path   = "repos/{owner}/{repo}/actions/permissions/workflow"
    )
    print("merge and Actions settings applied")
