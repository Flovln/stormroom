# stormroom

Simulated Event Storming for Claude Code. Give it a PRD: agents explore the domain, model it and challenge the model, you make the decisions in a local web app, and you come out with a shared glossary, a domain model, ready-to-build slices and a technical plan, before anyone writes code.

![stormroom: answering a gate, the timeline, slices with their examples, the technical plan, the hand-off](docs/media/demo.webp)

## Why

Most features never get a real Event Storming workshop: getting the domain experts and engineers in one room for hours is expensive. So the hard questions (what happens when a payment fails, who owns this step, do these two words mean the same thing) surface in code review or in production. stormroom runs the workshop's moves with agents and keeps you, and Product, as the people who decide.

- **Explore:** two stormers read the PRD, one as the domain expert, one as the engineer on call looking for what goes wrong; an archaeologist reads the existing code of each repo.
- **Model:** a modeler builds the timeline, the aggregates and their invariants, the bounded contexts, then cuts vertical slices with concrete ✅ / ❌ examples.
- **Challenge:** a challenger reviews the board with fresh eyes before anything is handed off.
- **Decide:** you answer three gates in a local app. Every answer is logged; questions only Product can answer go to Product.
- **Hand off:** a self-contained technical plan, then stories in your tracker or OpenSpec changes.

New to Event Storming? Read [what it is and what stormroom simulates](docs/event-storming.md).

## Install

Requires [Claude Code](https://claude.com/claude-code) and Node.js 20 or later. The plugin has no other dependency.

```
/plugin marketplace add Flovln/stormroom
/plugin install stormroom@stormroom
```

The skills and agents are then available in every project. To pin it for a team, add the marketplace and the plugin to the project's `.claude/settings.json` (`extraKnownMarketplaces`, `enabledPlugins`).

## Use

```
/stormroom:init                                   # once per project: boards folder, repos, integrations
/stormroom:storm <feature> <path-to-prd>          # the session: three gates in the app
/stormroom:plan <feature>                         # the technical plan: one more gate
/stormroom:publish <feature> jira <EPIC-KEY>      # stories in a tracker (or: markdown <folder>)
/stormroom:to-openspec <feature> <slice>          # or OpenSpec changes, one slice at a time
```

At each gate the app opens on `http://127.0.0.1:4848`. Answer with the keyboard, or type `ask` to answer in the terminal; type `pause` to stop and rerun the same command later.

## Try it without spending tokens

The repo ships a complete example: a fictional online bank's monthly fee invoicing, stormed, planned and partly published.

```
git clone https://github.com/Flovln/stormroom && cd stormroom
npm run demo                                      # then open http://127.0.0.1:4848
```

Browse the [PRD](examples/online-bank/prd.md), the [board](examples/online-bank/docs/discovery/monthly-fee-invoicing/board.md), the [technical plan](examples/online-bank/docs/discovery/monthly-fee-invoicing/tech-plan.md) and the [published stories](examples/online-bank/stories/invoicing-v0). The full run cost about $18.

## Integrations

Skills from other plugins can take over a step: interview you on the PRD before the session starts, write the glossary and ADRs where your team keeps its docs, turn Product's questions into a questionnaire, build a slice test-first. [mattpocock-skills](https://github.com/mattpocock/skills) fits every slot, and `/stormroom:init` offers it as a preset. See [configuration](docs/configuration.md#integrations).

Trackers plug in the same way: a connector is a manifest and a short adapter. Jira and markdown files are bundled; [write your own](docs/connectors.md) for Linear, GitHub Issues or anything with an MCP server.

## Docs

- [Event Storming, and why simulate it](docs/event-storming.md)
- [How it works](docs/how-it-works.md): steps, gates, agents, files, pause and resume, hand-off
- [The gate app](docs/app.md): views, keys, plan review, driving the session from the browser
- [Configuration](docs/configuration.md): the config file, repos, guidelines, integrations
- [Connectors](docs/connectors.md): publishing stories, and writing a connector
- [Reference](docs/reference.md): every command, agent and connector

## Contributing

Issues and pull requests are welcome; see [CONTRIBUTING.md](CONTRIBUTING.md). Released under the [MIT License](LICENSE).
