# Security

## Reporting a vulnerability

Please report it privately through [GitHub's private vulnerability reporting](https://github.com/Flovln/stormroom/security/advisories/new), not in a public issue. You should get an answer within a week.

## What to keep in mind

- **The gate app is local.** It listens on `127.0.0.1` only, refuses requests whose Host is not its own (DNS rebinding) and writes whose Origin is another site, accepts JSON writes only, and serves files from its `public/` folder only.
- **The app can drive your Claude Code session.** A message or a Run button in the app is handled as if you had typed it in the connected session, with that session's permissions. Do not expose the port to other machines.
- **Publishing is outward-facing.** `/stormroom:publish` creates items in a tracker only after you approve each one in the app, and checks the drafts for local IDs and session vocabulary first.
- **Boards may hold sensitive product information.** They are plain files in your project: decide whether to commit them.
