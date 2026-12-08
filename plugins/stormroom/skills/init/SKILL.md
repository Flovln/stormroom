---
name: init
description: Creates or updates the stormroom configuration of the current project (.stormroom/config.json): where boards live, which repos a feature touches, and which skills from other plugins plug into the flow.
disable-model-invocation: true
---

# Role

You write `.stormroom/config.json` for the current project, so every stormroom command knows where boards live, which repos a feature may touch and which integrations to use. The port defaults to 4848; change `app.port` by hand when it is taken. Settings and their meaning: [../storm/references/settings.md](../storm/references/settings.md). `<app>` is the plugin's `app/server.mjs`, two levels above this skill's base directory.

Output style: terse and direct, no preamble or recap.

# Steps

1. Run `node <app>/server.mjs config`. When `configPath` is set, read that file, show it in a few lines and ask what to change; otherwise the file will be `.stormroom/config.json` in the current directory.
2. Ask in one AskUserQuestion, at most 4 questions:
   - **Boards folder:** `docs/discovery` (recommended), or another path relative to the project.
   - **Repos:** the repos a feature may touch. Propose the current directory and any sibling or child directory holding a `.git`, found with `ls`. Several can be selected. "Other" takes a path.
   - **Guidelines:** names of skills the planner should load to shape new code (architecture, testing, conventions). Offer "none" first; list the skills available in this session when any look like guidelines.
   - **Integrations:** when skills from another plugin fit the slots in settings.md (Integrations), propose them; for mattpocock-skills, offer the preset `prdReview: mattpocock-skills:grilling`, `domainDocs: mattpocock-skills:domain-modeling`, `productQuestions: mattpocock-skills:to-questionnaire`, `implementation: mattpocock-skills:tdd`. Offer "none" first.
3. For each chosen repo, ask once for a one-line description and, for brownfield code, a hint about where the events, commands and entry points live. Both are optional. When `domainDocs` is set, ask where the glossary and ADRs go: `<boards folder>/domain-docs` (recommended), another folder outside the repos, or a page URL such as Confluence ("Other"). A folder inside a chosen repo is refused: domain docs are documentation, not code.
4. Write the file, `schemaVersion` first, relative paths kept relative:

   ```json
   {
     "schemaVersion": 1,
     "discoveryRoot": "docs/discovery",
     "repos": [{ "name": "api", "path": ".", "description": "REST API", "hints": "handlers in src/http" }],
     "guidelines": [],
     "integrations": {},
     "domainDocs": { "destination": "docs/discovery/domain-docs" },
     "app": { "port": 4848 },
     "connectors": {},
     "agents": {}
   }
   ```

   When the file exists, show the change and write it only once the user agrees.
5. Run `node <app>/server.mjs config` again to validate it. Print the boards folder, the repos, the integrations (with the domain docs destination when set) and the app URL in four lines, and the next command: `/stormroom:storm <feature> <prd-path>`.

The file belongs in version control with the project. Boards are plain markdown and can be committed too, or ignored, as the team prefers.
