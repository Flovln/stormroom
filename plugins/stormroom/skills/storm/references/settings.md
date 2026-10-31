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

Without a configuration file the defaults apply: boards in `docs/discovery` of the current directory, port 4848, no repos. Suggest `/stormroom:init` once, then carry on.

## Repos

A greenfield repo's `path` may not exist yet; there is no code to read. A repo outside the session's directories is unreadable until the user adds it with `/add-dir <path>`. When one is unreadable, say so and how to fix it, carry on with what is readable, and record the gap under Gaps in the board's Status.
