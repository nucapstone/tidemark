#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Apply the rulesets and the repository settings on GitHub?"
# MISE description = "Apply the rulesets and the repository settings they leave out"
"""
Creates or updates every ruleset `.github/rulesets/*.json` declares, as the
`gha:sync:rulesets` task, on the repository `gh` resolves, which is the one
`GH_REPO` names when it is set and the working tree's otherwise. The task
reads the rulesets as `Rulesets`, and it then sets the merge, homepage,
Actions, and Pages settings the rulesets leave to the repository itself.
It takes the homepage from the `Homepage` address `pyproject.toml` declares
under `[project.urls]`.
"""

from functools     import cached_property
from json          import dumps
from pathlib       import Path
from pydantic      import BaseModel
from pydantic_core import from_json
from subprocess    import check_output, run
from tomllib       import loads
from typing        import Self


class Rulesets(BaseModel, extra="forbid", frozen=True):
    """
    The rulesets `.github/rulesets/` declares, each keyed by the file it is
    read from, beside the homepage address, which is one of the repository
    settings the rulesets leave out.
    """

    declared : dict[Path, dict]
    homepage : str

    @cached_property
    def live(self) -> dict[str, int]:
        """
        Reads the id of every ruleset the repository carries, keyed by the
        ruleset's name.
        """
        return {ruleset["name"]: ruleset["id"] for ruleset in from_json(
            self.api("GET", "/rulesets")
        )}

    def api(self, method: str, path: str, body: dict | None = None) -> str:
        """
        Sends `method` to `path` under the repository `gh` resolves, sending
        `body` as JSON on stdin when given, and returns its stdout.
        """
        return self.gh(
            "api",
            f"repos/{{owner}}/{{repo}}{path}",
            "-X",
            method,
            body = body
        )

    def apply(self):
        """
        Updates each ruleset in place where the repository already carries a
        ruleset of the same name, and creates it otherwise.
        """
        for path, ruleset in self.declared.items():
            if (existing := self.live.get(ruleset["name"])) is not None:
                self.api("PUT", f"/rulesets/{existing}", ruleset)
                print(f"updated {ruleset['name']!r} from {path}")
            else:
                self.api("POST", "/rulesets", ruleset)
                print(f"created {ruleset['name']!r} from {path}")

    def configure(self):
        """
        Sets the merge, homepage, Actions, and Pages settings the rulesets
        leave to the repository itself, updating the Pages site where the
        repository has one and creating it where it has none.
        """
        self.gh(
            "repo",
            "edit",
            "--delete-branch-on-merge",
            "--enable-merge-commit=false",
            "--enable-rebase-merge=false",
            "--enable-squash-merge",
            f"--homepage={self.homepage}"
        )
        self.api(
            body = {
                "allow_update_branch"         : True,
                "squash_merge_commit_message" : "PR_BODY",
                "squash_merge_commit_title"   : "PR_TITLE"
            },
            method = "PATCH",
            path   = ""
        )
        self.api(
            body = {
                "allowed_actions"      : "all",
                "enabled"              : True,
                "sha_pinning_required" : True
            },
            method = "PUT",
            path   = "/actions/permissions"
        )
        self.api(
            body = {
                "can_approve_pull_request_reviews" : False,
                "default_workflow_permissions"     : "read"
            },
            method = "PUT",
            path   = "/actions/permissions/workflow"
        )
        pages = run(["gh", "api", "repos/{owner}/{repo}/pages"], capture_output=True)
        self.api(
            body   = {"build_type": "workflow"},
            method = "PUT" if pages.returncode == 0 else "POST",
            path   = "/pages"
        )
        print("merge, homepage, Actions, and Pages settings applied")

    @staticmethod
    def gh(*args: str, body: dict | None = None) -> str:
        """
        Runs `gh` with `args`, sending `body` as JSON on stdin when given,
        and returns its stdout.
        """
        return check_output(
            ["gh", *args, *(["--input", "-"] if body else [])],
            input = dumps(body) if body else None,
            text  = True
        )

    @classmethod
    def read(cls) -> Self:
        """
        Reads every ruleset `.github/rulesets/*.json` declares, in path
        order, and the `Homepage` address `pyproject.toml` declares.
        """
        manifest = loads(Path("pyproject.toml").read_text(encoding="utf-8"))
        return cls(
            declared = {
                path: from_json(path.read_text(encoding="utf-8"))
                for path in sorted(Path(".github/rulesets").glob("*.json"))
            },
            homepage = manifest["project"]["urls"]["Homepage"]
        )


if __name__ == "__main__":

    rulesets = Rulesets.read()
    rulesets.apply()
    rulesets.configure()
