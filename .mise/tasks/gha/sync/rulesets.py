#!/usr/bin/env -S uv run --exact --locked
# MISE confirm     = "Apply the rulesets and the repository settings on GitHub?"
# MISE description = "Apply the rulesets and the settings at `.github/settings.toml`"
"""
Creates or updates every ruleset `.github/settings.toml` declares under
`rulesets`, as the `gha:sync:rulesets` task, on the repository `gh`
resolves, then sends the repository the other settings the file declares.
The task reads the rulesets as `Rulesets`, each ruleset the repository
carries as a `ListedRuleset`, and the settings as `Settings`.
"""

from functools import cached_property
from pathlib   import Path
from pydantic  import BaseModel
from task_io   import GhCall
from typing    import ClassVar, Self

from tidemark.tooling.repo.tree import Tree


class ListedRuleset(BaseModel, extra="ignore", frozen=True):
    """
    One ruleset the repository carries, as GitHub's listing of the
    repository's rulesets returns it.
    """

    id   : int
    name : str


class Rulesets(BaseModel, extra="forbid", frozen=True):
    """
    The rulesets `.github/settings.toml` declares, each held as its table
    writes it, which is the body the task sends GitHub, and keyed by the
    table's name.
    """

    declared: dict[str, dict]

    @cached_property
    def live(self) -> dict[str, int]:
        """
        Reads the id of every ruleset on every page of the repository's
        listing, keyed by the ruleset's name.
        """
        return {
            ruleset.name: ruleset.id
            for ruleset in GhCall.listing("rulesets").entries(
                ListedRuleset.model_validate
            )
        }

    def apply(self):
        """
        Updates each ruleset in place where the repository already carries a
        ruleset of the same name, and creates it otherwise.
        """
        for key, ruleset in self.declared.items():
            name = ruleset["name"]
            if (existing := self.live.get(name)) is not None:
                GhCall.api(f"rulesets/{existing}", body=ruleset, method="PUT").output()
                print(f"updated {name!r} from rulesets.{key}")
            else:
                GhCall.api("rulesets", body=ruleset, method="POST").output()
                print(f"created {name!r} from rulesets.{key}")

    @classmethod
    def read(cls, tree: Tree) -> Self:
        """
        Reads the `rulesets` tables of the settings file, in the order
        declared, through `tree`.
        """
        return cls(declared=tree.parsed(Settings.file)["rulesets"])


class Settings(BaseModel, extra="forbid", frozen=True):
    """
    The repository settings `.github/settings.toml` declares, each table
    held as its file writes it, beside the domain the `Homepage` address
    names, which the task sends as the homepage and as the Pages site's
    domain, and the topics `[project].keywords` lists.
    """

    file: ClassVar[Path] = Path(".github/settings.toml")

    actions    : dict
    domain     : str
    pages      : dict
    repository : dict
    switches   : dict[str, bool]
    topics     : list[str]
    workflow   : dict

    def apply(self):
        """
        Sends every setting on each run, in the order below:

        - The `repository` body to the repository itself, with the domain as
          its homepage
        - The topics, which replace every topic the repository carries
        - Each endpoint `switches` names, meaning Dependabot's alerts and
          security updates, immutable releases, and private vulnerability
          reporting, turned on through `PUT` where its value is true and off
          through `DELETE` where it is false
        - The `actions` body to the Actions permissions and the `workflow`
          body to the workflow token's permissions
        - The `pages` body, through `configure_pages`
        """
        GhCall.api(
            "",
            body   = self.repository | {"homepage": self.domain},
            method = "PATCH"
        ).output()
        GhCall.api("topics", body={"names": self.topics}, method="PUT").output()
        for path, enabled in self.switches.items():
            GhCall.api(path, method="PUT" if enabled else "DELETE").output()
        GhCall.api("actions/permissions", body=self.actions, method="PUT").output()
        GhCall.api(
            "actions/permissions/workflow",
            body   = self.workflow,
            method = "PUT"
        ).output()
        self.configure_pages()
        print(f"applied the settings {self.file} declares")

    def configure_pages(self):
        """
        Updates the Pages site with the `pages` body and the domain
        where the repository has a site, and creates it otherwise from
        `build_type` alone, the one setting of these the create endpoint
        takes.
        """
        if GhCall.api("pages").attempt().returncode == 0:
            GhCall.api(
                "pages",
                body   = self.pages | {"cname": self.domain},
                method = "PUT"
            ).output()
        else:
            GhCall.api(
                "pages",
                body   = {"build_type": self.pages["build_type"]},
                method = "POST"
            ).output()

    @classmethod
    def read(cls, tree: Tree) -> Self:
        """
        Reads the settings at `file` through `tree`, beside the domain and
        the keywords `pyproject.toml` declares, and without the `labels` and
        `rulesets` the file holds for `Rulesets` and the label sync.
        """
        return cls.model_validate(
            {
                key: table
                for key, table in tree.parsed(cls.file).items()
                if key not in {"labels", "rulesets"}
            } | {"domain": tree.domain, "topics": tree.keywords}
        )


if __name__ == "__main__":

    tree = Tree()
    Rulesets.read(tree).apply()
    Settings.read(tree).apply()
