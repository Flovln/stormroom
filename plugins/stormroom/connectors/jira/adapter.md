# Jira adapter

Atlassian MCP server. Load the tools with ToolSearch. Their names carry a prefix that depends on how the server is installed (`mcp__atlassian__…`, `mcp__claude_ai_Atlassian_MCP__…`): match on the name after the prefix, and look up any operation missing from the list with the server's discovery tool when it has one. If no Atlassian tool is available, stop and tell the user to connect Atlassian (claude.ai connector settings, or `/mcp`).

- **Site:** `connectors.jira.site` in the settings, or the only accessible site, or ask. Get the cloud ID with `getAccessibleAtlassianResources`.
- **Format:** `contentFormat: "markdown"` for descriptions and comments.
- **Container:** the epic. Read it with `getJiraIssue`, check it is an Epic, and note its project. A board, backlog or project link holds no epic key: ask for the epic instead of guessing.
- **Story type and fields:** `getJiraProjectIssueTypesMetadata`, then `getJiraIssueTypeMetaWithFields` with `requiredFieldsOnly: false`. Note the required fields, any field named like "Acceptance Criteria" (put the criteria there instead of the description), and how children attach to the epic (`parent`, or an epic link field).
- **Existing children:** `searchJiraIssuesUsingJql` with `parent = <EPIC-KEY>`.
- **Create:** `createJiraIssue` with `parent: <EPIC-KEY>`; labels and custom fields go in `additional_fields`. If the created story shows no parent, set it with `editJiraIssue` (`{"parent": {"key": "<EPIC-KEY>"}}`, or the epic link field).
- **Link:** `createIssueLink` with `type: "Blocks"`: `inwardIssue` is the story that blocks (the dependency), `outwardIssue` the story that is blocked.
- **Comment:** `addCommentToJiraIssue` on the epic.
- **Labels:** the feature slug and the repo names.
