# Session channel

The gate app shows what the session is doing and lets the user write to it. `<app>` is the plugin's `app/server.mjs`; `<url>` is the app URL from the settings (settings.md); `<feature>` is the board slug.

## Say

Publish the session state at each transition:

```
node <app> say <feature> <state> "<title>" [<markdown file>]
```

| When | state | title | file |
|---|---|---|---|
| A step or agent run starts | `working` | `<step>: <what runs>` | none |
| A gate opens | `gate` | `Gate <n>: <gate title>` | none |
| A flow ends, or you answer a message | `idle` | the outcome in a few words | the summary you would print: outcome, key numbers, next commands |
| The user pauses | `paused` | `Paused at <step>` | how to resume |

Write the markdown file in your scratchpad. Keep it short: what happened, what's next. A file becomes Claude's reply in the app's conversation.

## Listen

Every wait goes through the app, so it can also deliver messages:

```
node <app> wait <feature> [<gate n>]
```

Run it in the background (`run_in_background`, timeout 7200000). It keeps a heartbeat, so the app shows the session as listening, and exits with one JSON line:

- `{"event":"answers"}`: the gate's answers are recorded. Continue the flow.
- `{"event":"message","text":…}`: the user typed this in the app; only the user writes there. Treat it as the user's message: answer it, or do what it asks. Reply with `say … idle "<title>" <file>`, print one line in the terminal (`Replied in the app.`), then listen again, on the same gate when one is still open.
- Stopped at its time limit: run it again.

After a flow closes, keep listening until the user writes `stop` (in the app or in the terminal) or ends the session.

## Run requests

A message that starts with `run:` asks you to run a command, e.g. `run: /stormroom:publish <feature> jira PROJ-123` (the container may also be a link):

- `/stormroom:<skill> <args>`: read `<plugin>/skills/<skill>/SKILL.md` (`<plugin>` is the plugin root, the folder holding `skills/` and `app/`) and follow it with those arguments, exactly as if the user had typed the command.
- Any other slash command (`/opsx:continue <change>`, …): invoke it with the Skill tool.

Say `working` with the command as title, run it to its close, then say `idle` with its summary and listen again.

## Plan comments

A message that starts with `review:` lists comments the user wrote in Plan review. They are in `work/plan-comments.json` with status `sent`; each has a `section` (plan section number), an optional `brief` (`S<n>`), an optional `quote`, a `kind` and the `text`. Handle the whole batch in one go:

1. Read only the commented sections of `tech-plan.md` (by their `## <n>.` or `### S<n>` heading), not the whole plan.
2. `question`: answer in two to five lines, grounded in the plan, the board or the code.
3. `change`: edit that section of the plan, following the planner's rules (self-contained, IDs in parentheses, valid Mermaid). Decline, with the reason and what would be needed, when the change contradicts a decision or the board. Log each applied change as a decision: `- <date> D<n> [plan] C<n> <comment> → <what changed>`.
4. Record each outcome: `node <app> comment <feature> C<n> answered|applied|declined <reply file>` (one or two lines; for applied, say what changed).
5. When a change was applied, bump the plan's Version.
6. Say `idle` with counts by outcome, then listen again.

## App

When `curl -sf <url>/api/health` fails, start the app with `nohup node <app> >/dev/null 2>&1 &` and open `<url>/#<feature>/gate`.

## Start

At Step 0, if `work/inbox.json` exists, it holds a message the user sent while no session was listening. Read it, delete it, and handle it once the board is loaded.
