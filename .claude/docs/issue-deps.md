# GitHub Issue Dependencies

GitHub's Issue Dependencies feature (*the **Mark as blocked by** UI introduced in late 2025*) is the canonical surface for issue-to-issue prerequisite relationships on the repository, so every entry in a spec's `depends` frontmatter gets a matching blocking edge on GitHub and the issue sidebar mirrors what the spec codified. This file holds what the feature exposes, the recipe for adding and removing an edge, and the check that proves an edge landed, and whenever a spec gains, drops, or changes a `depends` entry, GitHub is updated the same turn.

## The Limits That Hold

- The feature is exposed through GraphQL, through the [REST endpoints](https://docs.github.com/en/rest/issues/issue-dependencies) under `/repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by`, and since `gh` 2.94.0 through the [`--blocked-by`](https://cli.github.com/manual/gh_issue_create) flag of `gh issue create` and the `--add-blocked-by` flag of `gh issue edit`, and the recipes below keep to GraphQL, because mise pins no `gh` release and every release reaches it
- The mutation is `addBlockedBy`, and `addIssueDependency` does not exist
- Both `issueId` and `blockingIssueId` are GraphQL node IDs of the form `I_kwDO...` rather than issue numbers, so each edge needs a lookup query first
- A timeline event a mutation leaves is permanent, since only GitHub Support can remove it, so the wrong mutation marks the issue for good
- Every mutation below reaches GitHub and waits for explicit approval per `CLAUDE.md` → Agent Authorization, so the edges for a batch of freshly filed specs are presented as one recipe and wired together on the go-ahead
- Sub-issues are distinct from blocking, in that `addSubIssue` and `removeSubIssue` exist for parent-child roll-ups, which *Tidemark* does not use, so every prerequisite is a blocking relationship and `addSubIssue` is reached for only if the user explicitly requests roll-up tracking

## Confirming the Mutation

Before invoking any mutation, confirm its name and its input shape against the schema, and never alias a mutation name in the query, because `mutation { addBlockedBy: addSubIssue(...) }` runs `addSubIssue` while the response reads as `addBlockedBy`:

```bash
gh api graphql -f query='{ __schema { mutationType { fields { name } } } }' --jq '.data.__schema.mutationType.fields[] | select(.name | test("Block")) | .name'
gh api graphql -f query='{ __type(name: "AddBlockedByInput") { inputFields { name type { name kind ofType { name } } } } }'
```

## Adding a Blocker

One edge takes a lookup for the dependent issue's node ID, a lookup for the blocker's, and then the mutation:

```bash
DEP_ID=$(gh api graphql -f query='
  query {
    repository(owner: "nucapstone", name: "tidemark") {
      issue(number: 14) { id }
    }
  }
' --jq '.data.repository.issue.id')

BLOCKER_ID=$(gh api graphql -f query='
  query {
    repository(owner: "nucapstone", name: "tidemark") {
      issue(number: 12) { id }
    }
  }
' --jq '.data.repository.issue.id')

gh api graphql -f query="
  mutation {
    addBlockedBy(input: {
      issueId: \"$DEP_ID\",
      blockingIssueId: \"$BLOCKER_ID\"
    }) {
      issue { number }
    }
  }
"
```

## Removing a Blocker

Removing a blocker runs the same node-ID lookup and then calls `removeBlockedBy(input: { issueId, blockingIssueId })`, which serves a spec whose `depends` frontmatter drops an entry and never removes a relationship while the prerequisite still applies.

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
