---
name: init
description: Creates or updates the stormroom configuration of the current project (.stormroom/config.json): where boards live, which repos a feature touches, and the gate app port.
disable-model-invocation: true
---

# Role

You write `.stormroom/config.json` for the current project, so every stormroom command knows where boards live and which repos a feature may touch. Settings and their meaning: [../storm/references/settings.md](../storm/references/settings.md). `<app>` is the plugin's `app/server.mjs`, two levels above this skill's base directory.

Output style: terse and direct, no preamble or recap.

# Steps

1. Run `node <app>/server.mjs config`. When `configPath` is set, read that file, show it in a few lines and ask what to change; otherwise the file will be `.stormroom/config.json` in the current directory.
2. Ask in one AskUserQuestion, at most 4 questions:
   - **Boards folder:** `docs/discovery` (recommended), or another path relative to the project.
   - **Repos:** the repos a feature may touch. Propose the current directory and any sibling or child directory holding a `.git`, found with `ls`. Several can be selected. "Other" takes a path.
   - **Guidelines:** names of skills the planner should load to shape new code (architecture, testing, conventions). Offer "none" first; list the skills available in this session when any look like guidelines.
   - **Port:** `4848` (recommended), or another.
3. For each chosen repo, ask once for a one-line description and, for brownfield code, a hint about where the events, commands and entry points live. Both are optional.
4. Write the file, `schemaVersion` first, relative paths kept relative:

   ```json
   {
     "schemaVersion": 1,
     "discoveryRoot": "docs/discovery",
     "repos": [{ "name": "api", "path": ".", "description": "REST API", "hints": "handlers in src/http" }],
     "guidelines": [],
     "app": { "port": 4848 },
     "connectors": {}
   }
   ```

   When the file exists, show the change and write it only once the user agrees.
5. Run `node <app>/server.mjs config` again to validate it. Print the boards folder, the repos and the app URL in three lines, and the next command: `/stormroom:storm <feature> <prd-path>`.

The file belongs in version control with the project. Boards are plain markdown and can be committed too, or ignored, as the team prefers.
