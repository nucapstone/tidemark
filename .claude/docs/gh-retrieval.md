# Retrieving Published Assets From GitHub

GitHub is the source of truth for every artifact that has been published, covering a filed issue's body, a PR's title and body, an issue or PR comment, a release's notes, and a milestone's description, and no local copy is kept. This file holds the recipe for reading each one back, whereas the one forward-looking local artifact that does survive, the unfiled spec, is described at `.claude/docs/git-workflow.md` → Documentation Ceremony.

Every recipe carries `--repo nucapstone/tidemark`, because the parent `tidemark/` directory is not itself a git repository and a bare `gh` call from there fails with `not a git repository`. A recipe run from inside a worktree resolves the repo on its own, and carrying the flag anyway costs nothing.

## Recipes by Asset

| **Asset** | **Recipe** |
|---|---|
| A filed issue's spec, labels, milestone, assignees | *`gh issue view 12 --repo nucapstone/tidemark --json title,body,labels,milestone,assignees`* |
| The close comment recording why an issue ended `not planned` | *`gh issue view 12 --repo nucapstone/tidemark --comments`* |
| The PR that closed an issue, found by the `[N]` in its title | *`gh pr list --repo nucapstone/tidemark --state all --search "12 in:title" --json number,title,body`* |
| The two most recent merged PR bodies, read for section order and bullet shape | *`gh pr list --repo nucapstone/tidemark --state merged --limit 2 --json number,title,body -q '.[] \| .body'`* |
| A release body, by its bare-semver tag | *`gh release view 0.2.0 --repo nucapstone/tidemark --json body -q '.body'`* |
| A milestone description, which needs `state=all` because a shipped week's milestone is closed | *`gh api '/repos/nucapstone/tidemark/milestones?state=all' --jq '.[] \| select(.title == "0.2") \| .description'`* |
| Everything a shipped week landed, which is also what a checkin summarizes | *`gh issue list --repo nucapstone/tidemark --milestone 0.2 --state closed`* |
| The live labels, to confirm a sync landed | *`gh label list --repo nucapstone/tidemark --json name,color,description`* |
| The live rulesets, to confirm an apply landed | *`gh api repos/nucapstone/tidemark/rulesets --jq '.[] \| {id, name, target, enforcement}'`* |

- Each closed issue links to the PR that closed it, and that PR body carries the Implementation Notes recording where the build departed from the spec, which is the pairing to read whenever the question is why the shipped behavior differs from what the spec described
- A label on the repository that the registry does not declare is reported by `mise run gha:sync:labels` rather than deleted, because deleting a label strips it from every issue and PR that carried it

## Reading an Issue's Dependencies

An unfiled spec's `depends` frontmatter never reaches the issue body, because filing wires each dependency into GitHub's native issue dependencies instead, following `.claude/docs/issue-deps.md`. Read them back through GraphQL, where the field is `blockedBy` rather than the `blockedByIssues` a guess made without introspection produces:

```bash
gh api graphql -f query='
query {
  repository(owner: "nucapstone", name: "tidemark") {
    issue(number: 12) {
      blockedBy(first: 20) { totalCount nodes { number title state } }
    }
  }
}'
```

The reciprocal `blocking` field lists the issues a given issue unblocks, and `issueDependenciesSummary` gives the counts alone.

## Sweeping the Merged Corpus

When a phrasing or convention is contested, the established form is whatever the merged corpus already uses, so sweep it before proposing a fix rather than substituting a guess. One paginated call pulls every PR body, flattens each to a single line, and keeps the lines matching a pattern through jq's `test` with the `"i"` flag, which ignores case, so the filter runs inside `gh` rather than in a pipe that would keep the call inside the sandbox:

```bash
gh api --paginate '/repos/nucapstone/tidemark/pulls?state=all&per_page=100' \
  --jq '.[] | "\(.number)\t\(.title)\t\(.body // "" | gsub("\n"; " "))" | select(test("<pattern>"; "i"))'
```

Sweeping issue bodies instead takes the `issues` endpoint with the PRs filtered out, which that endpoint also returns:

```bash
gh api --paginate '/repos/nucapstone/tidemark/issues?state=all&per_page=100' \
  --jq '.[] | select(.pull_request == null) | "\(.number)\t\(.title)\t\(.body // "" | gsub("\n"; " "))" | select(test("<pattern>"; "i"))'
```

Both calls return the whole corpus in a single request, so a sweep that needs several patterns saves the corpus to a scratch file once, through `mise run gha:save` with the same arguments and no `select`, and greps that file repeatedly.
