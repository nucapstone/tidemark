# GitHub Issue Dependencies

GitHub's Issue Dependencies feature (*the **Mark as blocked by** UI introduced in late 2025*) is the canonical surface for issue-to-issue prerequisite relationships on the repository, so every entry in a spec's `depends` frontmatter gets a matching blocking edge on GitHub and the issue sidebar mirrors what the spec codified. This file holds what the feature exposes, the recipe for adding and removing an edge, and the check that proves an edge landed, and whenever a spec gains, drops, or changes a `depends` entry, GitHub is updated the same turn.

## The Limits That Hold

- The feature is exposed through GraphQL, through the [REST endpoints](https://docs.github.com/en/rest/issues/issue-dependencies) under `/repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by`, and through the flags of `gh` itself, [`--blocked-by`](https://cli.github.com/manual/gh_issue_create) on `gh issue create` since `gh` 2.94.0 and [`--add-blocked-by` and `--remove-blocked-by`](https://cli.github.com/manual/gh_issue_edit) on `gh issue edit` in the release `.mise/config.toml` pins, and the recipes below keep to those flags, which name each issue by its number
- Each recipe runs as a call of its own, since `gh` sharing a call with another command, a substitution, or a pipe stays inside the sandbox, where it cannot reach the credential the keychain holds, per `.claude/docs/reproducibility.md` → Commands Outside the Sandbox
- A timeline event an edge leaves is permanent, since only GitHub Support can remove it, so an edge added to the wrong issue marks it for good
- Every edge below reaches GitHub and waits for explicit approval per `CLAUDE.md` → Agent Authorization, so the edges for a batch of freshly filed specs are presented as one recipe and wired together on the go-ahead
- Sub-issues are distinct from blocking, in that `addSubIssue` and `removeSubIssue` exist for parent-child roll-ups, which *Tidemark* does not use, so every prerequisite is a blocking relationship and `addSubIssue` is reached for only if the user explicitly requests roll-up tracking

## Adding a Blocker

One edge takes one call naming the dependent issue and its blocker, here marking #14 as blocked by #12:

```bash
gh issue edit 14 --repo nucapstone/tidemark --add-blocked-by 12
```

## Removing a Blocker

Removing a blocker takes the same call with `--remove-blocked-by`, which serves a spec whose `depends` frontmatter drops an entry and never removes a relationship while the prerequisite still applies:

```bash
gh issue edit 14 --repo nucapstone/tidemark --remove-blocked-by 12
```

## Verifying

After wiring edges, treat each one as unwired until a check proves it landed.

1. Open the issue page on GitHub and confirm the Blocked by section in the sidebar lists the expected prerequisites
2. Read the `blockedBy` field programmatically when the page is not at hand:

   ```bash
   gh api graphql -f query='
     query { repository(owner: "nucapstone", name: "tidemark") {
       issue(number: 14) { blockedBy(first: 10) { nodes { number title } } }
     } }
   ' --jq '.data.repository.issue.blockedBy.nodes[] | "  #\(.number) \(.title)"'
   ```
