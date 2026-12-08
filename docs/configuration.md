# Configuration

Everything project-specific lives in `.stormroom/config.json`, never in the plugin. `/stormroom:init` writes it for you. Without one, defaults apply: boards in `docs/discovery` of the current folder, port 4848, no repos.

```json
{
  "schemaVersion": 1,
  "discoveryRoot": "docs/discovery",
  "repos": [
    { "name": "api", "path": ".", "description": "REST API in Go", "hints": "handlers in internal/http, events in internal/events" },
    { "name": "web", "path": "../web", "description": "React front end" }
  ],
  "guidelines": ["my-team:backend-architecture"],
  "integrations": { "prdReview": "mattpocock-skills:grilling", "domainDocs": "mattpocock-skills:domain-modeling" },
  "domainDocs": { "destination": "~/team-docs/online-bank" },
  "app": { "port": 4848 },
  "connectors": { "jira": { "site": "your-org.atlassian.net" } },
  "agents": { "archaeologist": { "model": "sonnet" } }
}
```

| Key | Meaning |
|---|---|
| `schemaVersion` | Version of this format. A newer version than the plugin supports is refused with a message to update |
| `discoveryRoot` | Folder holding the boards and the shared glossary |
| `repos` | Repos a feature may touch: `name`, `path`, optional `description` and `hints` (where the `archaeologist` should start reading). A greenfield repo's path may not exist yet |
| `guidelines` | Skills the `planner` loads to shape new code, such as your architecture or testing conventions. Without any, it falls back to SOLID and Domain-Driven Design |
| `integrations` | Skills from other plugins plugged into the flow (below) |
| `domainDocs.destination` | Where the `domainDocs` integration writes the glossary and ADRs: a folder or a page URL (Confluence, Notion). Default `<discoveryRoot>/domain-docs`. A folder inside one of the `repos` is refused: domain docs are documentation, not code |
| `app.port` | Port of the gate app |
| `connectors` | Settings per connector, for example `jira.site` |
| `agents` | The model one agent runs on: `sonnet`, `opus`, `haiku` or `fable`, per agent (`archaeologist`, `challenger`, `modeler`, `planner`, `stormer`). Unset, an agent follows your session's model, or your default subagent model when you have one |

Relative paths resolve against the folder that holds `.stormroom/`. `~` means your home folder.

## Lookup

1. `STORMROOM_CONFIG`, when set, points at the file.
2. Otherwise the nearest `.stormroom/config.json`, walking up from the current folder. A workspace folder that is not itself a repo can hold one for all its repos.
3. Otherwise `~/.config/stormroom/config.json`.
4. Otherwise the defaults.

`STORMROOM_PORT` and `STORMROOM_DISCOVERY_ROOT` override the file. `node <plugin>/app/server.mjs config` prints the resolved settings, or what is wrong with the file.

## Integrations

A slot names a skill from another plugin that takes over one step. Unset, or not installed in the session, the built-in behaviour applies.

| Slot | When | Built in | mattpocock-skills |
|---|---|---|---|
| `prdReview` | Before any agent runs | none | `mattpocock-skills:grilling` interviews you on the PRD's gaps |
| `domainDocs` | After finalize | the shared glossary | `mattpocock-skills:domain-modeling` writes the terms and the key decisions as ADRs to `domainDocs.destination`, never into a repo |
| `productQuestions` | When questions remain for Product | "Copy for Slack / email" | `mattpocock-skills:to-questionnaire` turns them into a questionnaire |
| `implementation` | After the plan | `to-openspec`, `publish` | `mattpocock-skills:tdd` builds one slice brief test-first |

A skill that only you can invoke is suggested as the next command rather than called. `/stormroom:init` offers the mattpocock-skills preset when that plugin is installed (`/plugin install mattpocock-skills@claude-plugins-official`).
