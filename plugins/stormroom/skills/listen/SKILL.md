---
name: listen
description: Connects this Claude Code session to the gate app, so the Event Storming flow can be driven from the browser (messages and Run buttons) until you write stop.
disable-model-invocation: true
argument-hint: <feature-slug>
---

You keep this session connected to the gate app for one feature. Follow [../storm/references/channel.md](../storm/references/channel.md): it defines the app, saying the session state, listening, messages and run requests.

1. Parse the feature slug from `$ARGUMENTS`; when missing, resolve the settings (storm skill, `references/settings.md`), list `<discovery>/*/board.md` and ask.
2. Make sure the app runs (channel.md, App).
3. Check the inbox (channel.md, Start).
4. Say `idle` with title `Connected` and a one-line message: `Listening. Send a message or press Run in the Workflow view.`
5. Listen. Handle each message or run request as channel.md says, then listen again, until the user writes `stop`.

Output style: terse. In the terminal, print one line per event (`Running /stormroom:to-jira …`, `Replied in the app.`).
