# Connectors

A connector lets `/stormroom:publish` turn the slice briefs of a READY plan into items in a tracker. The flow is the same for every tracker: draft each story, check that none leaks session vocabulary or local IDs, let you approve each one in the gate app, create the approved ones in delivery order, link their dependencies, and record each key on the brief's Tracking line.

```
/stormroom:publish <feature> <connector> <container> [S1 S2 …] [--dry-run]
/stormroom:publish monthly-fee-invoicing jira https://your-org.atlassian.net/browse/BANK-1
/stormroom:publish monthly-fee-invoicing markdown invoicing-v0
```

`--dry-run` writes the drafts and stops: no tracker call, no account needed.

## Bundled connectors

| Connector | Status | Needs |
|---|---|---|
| `jira` | Tested: the reference implementation | The Atlassian MCP server (claude.ai connector or `/mcp`); `connectors.jira.site` for links |
| `markdown` | Example: writes stories as files with Claude's own tools | Nothing. `connectors.markdown.root` sets the folder (default `stories`) |

The markdown connector is also the template for writing your own: it exercises every capability without an account. See the stories it published in [examples/online-bank/stories](../examples/online-bank/stories/invoicing-v0).

## Writing a connector

A connector is a folder with two files. Put it in `.stormroom/connectors/<id>/` of your project; a project connector with the id of a bundled one replaces it.

**`connector.json`**, the contract (a sketch for Linear; use the tool names of your MCP server):

```json
{
  "schemaVersion": 1,
  "id": "linear",
  "name": "Linear",
  "kind": "tracker",
  "status": "example",
  "container": {
    "label": "project",
    "placeholder": "project key or link",
    "refPatterns": ["^(?<key>[A-Z]+)$", "/project/(?<key>[a-z0-9-]+)"]
  },
  "item": { "label": "issue", "keyPattern": "^[A-Z]+-\\d+$", "url": "https://linear.app/{workspace}/issue/{key}" },
  "config": { "workspace": "Linear workspace slug" },
  "capabilities": {
    "readContainer": { "tools": ["get_project"] },
    "listChildren": { "tools": ["list_issues"] },
    "createItem": { "tools": ["create_issue"] },
    "linkBlocks": { "tools": ["create_issue_relation"], "fallback": "Append 'Blocked by: <keys>' to the description" },
    "comment": { "tools": ["create_comment"] }
  },
  "adapter": "adapter.md"
}
```

| Field | Meaning |
|---|---|
| `container` | What stories are published under (epic, project, folder). `refPatterns` are regular expressions with a `key` group; the first that matches the user's text gives the key, and text that matches none is refused instead of guessed. `uppercase` normalises the key |
| `item` | What a story becomes. `url` may use `{key}` and any setting from `config`; the app links keys only when every setting it needs is configured |
| `config` | Settings read from `connectors.<id>` in the project config, with a description each |
| `capabilities` | `createItem` is required; `readContainer`, `listChildren`, `linkBlocks` and `comment` are optional. Each lists the tools it uses. MCP tool names are matched without their install-specific prefix (`mcp__<server>__`), so the same connector works however the server was added. A `fallback` says what to do when the capability is missing |
| `status` | `tested` or `example`, shown in the docs and the app |

**`adapter.md`**, the prose the publish skill follows for this tracker: how to find its tools, which fields are required, how items attach to the container, the direction of a "blocks" link, labels. Keep it to what differs from the generic flow; the [Jira adapter](../plugins/stormroom/connectors/jira/adapter.md) is a good model.

## Checking a connector

```
node <plugin>/app/server.mjs connectors          # lists connectors and what is wrong with each
node <plugin>/app/server.mjs ref linear BANK     # prints the container key, or fails
node <plugin>/app/server.mjs leaks drafts.md     # lines that would leak session vocabulary or IDs
```

Then run `/stormroom:publish <feature> <id> <container> --dry-run` on a board and read the drafts.
