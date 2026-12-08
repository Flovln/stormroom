# Settings

Everything that depends on the project (where boards live, which repos a feature touches, the port of the gate app) comes from the stormroom configuration, never from the plugin's own files. `<app>` is the plugin's `app/server.mjs`.

## Resolve

Once per command, before anything else:

```
node <app> config
```

It prints the resolved configuration as JSON. On an error it prints the problem: show it and stop. Agents have no access to this command: when a brief mentions the settings file, write the output to `<board>/work/settings.json` (`node <app> config > <board>/work/settings.json`) and pass that path.

| Key | Meaning |
|---|---|
| `configPath` | The file used, or `null` when defaults apply |
| `discoveryRoot` | Absolute folder holding the boards and the shared glossary (`<discovery>` in the skills) |
| `url` | Where the gate app listens, for example `http://127.0.0.1:4848` |
| `repos` | `[{ name, path, description, hints }]`: repos a feature may touch. Propose them at Step 0 of `storm`; `hints` tell the `archaeologist` where to start reading |
| `guidelines` | Names of skills the `planner` loads to shape new code (architecture, testing, front-end conventions), when they exist in the session |
| `connectors` | Settings per connector, for example `jira.site` |
| `domainDocs` | `{ destination }`: where the `domainDocs` integration writes the glossary and ADRs, an absolute folder or a URL (a Confluence or Notion page, for example). Never inside a repo; default `<discovery>/domain-docs` |
| `integrations` | Skills from other plugins plugged into the flow, by slot (below) |
| `agents` | `{ <agent>: { model } }`: the model one agent runs on (`sonnet`, `opus`, `haiku` or `fable`). Pass it as `model` when launching that agent; an agent without one follows the session or the user's default subagent model |

Without a configuration file the defaults apply: boards in `docs/discovery` of the current directory, port 4848, no repos. Suggest `/stormroom:init` once, then carry on.

## Integrations

A slot names a skill from another plugin that takes over one step of the flow. When the slot is unset, or its skill is not available in the session, the built-in behaviour applies and nothing is said.

| Slot | When | Built in | For example (mattpocock-skills) |
|---|---|---|---|
| `prdReview` | `storm` Step 0, before any agent runs | none: the session starts from the PRD as written | `mattpocock-skills:grilling` interviews you on the PRD's gaps |
| `domainDocs` | `storm` Step 4, after finalize | the shared glossary in `<discovery>/glossary.md` | `mattpocock-skills:domain-modeling` writes the settled terms and the key decisions as ADRs to `domainDocs.destination` |
| `productQuestions` | `storm` Step 4, when questions remain for Product | the Product gate's "Copy for Slack / email" | `mattpocock-skills:to-questionnaire` turns them into a questionnaire |
| `implementation` | `plan` close | `to-openspec` and `publish` | `mattpocock-skills:tdd` builds one slice brief test-first |

Invoke the slot's skill with the Skill tool at that point, passing the paths it needs (PRD, glossary, board, plan or brief). A skill that only the user can invoke (`disable-model-invocation`) cannot be called that way: print it as the suggested next command instead, with its arguments.

## Repos

A greenfield repo's `path` may not exist yet; there is no code to read. A repo outside the session's directories is unreadable until the user adds it with `/add-dir <path>`. When one is unreadable, say so and how to fix it, carry on with what is readable, and record the gap under Gaps in the board's Status.
