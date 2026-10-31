# Event Storming, and why simulate it

## The method

Event Storming is a workshop format created by Alberto Brandolini. Domain experts and engineers stand in front of a long wall and put down, on sticky notes, everything that happens in the business as **domain events**: facts in the past tense that a domain expert recognises ("Invoice Issued", "Payment Received"). The events are then ordered into a timeline, and the group adds what causes each one and what it needs:

| Block | Sticky | What it is | Example |
|---|---|---|---|
| Domain event | orange | A business fact, in the past tense | Invoice Issued |
| Command | blue | An intent that causes an event | Issue Invoice |
| Actor | small yellow | The role that issues a command | Billing Admin |
| Policy | lilac | "Whenever X happens, do Y": the reaction to an event | Whenever Invoice Issued, Send Invoice Notice |
| Read model | green | The information an actor needs to decide | Open Invoices |
| External system | pink | A system outside the domain | Payment Provider |
| Aggregate | pale yellow | The thing that enforces the rules when a command arrives | Invoice |
| Hot spot | red | A question, conflict or assumption | Can an invoice be voided after a payment? |

The grammar reads: an **actor** looks at a **read model**, issues a **command**, an **aggregate** decides, an **event** happens, a **policy** reacts with the next command.

The value is not the diagram. It is what happens while building it: people discover that they use one word for two things, that a step nobody owns exists, that a rule only lives in someone's head. Those discoveries become a shared vocabulary (the *ubiquitous language* of Domain-Driven Design), explicit rules, and boundaries between parts of the system (*bounded contexts*).

## What stormroom simulates

A real workshop needs the right people in one room for hours. Most features never get one, so the questions surface later, in code review or in production. stormroom runs the workshop's moves with agents and keeps you as the decision maker:

| In the workshop | In stormroom |
|---|---|
| Everyone writes events at once (chaotic exploration) | Two `stormer` agents read the PRD, one as the domain expert, one as the engineer on call looking for what goes wrong |
| Someone reads the existing system | An `archaeologist` per repo reconstructs the events, commands and rules the code already implements, with file:line evidence |
| The facilitator orders the wall, names things, finds the hot spots | The `modeler` builds the timeline, the aggregates and contexts, then cuts vertical slices with example maps |
| A sceptic asks "what about…?" | The `challenger` reviews the board with fresh eyes before anything is handed off |
| Domain experts answer the hot spots | You answer at three gates, in a local web app; questions only Product can answer go to Product |

Every element on the board carries its source: the PRD section, the code location, your decision, or an open question. Business facts nobody gave never appear as facts; they become questions.

## What you get

- **A shared glossary**, one section per bounded context, reused by every later feature.
- **A domain model**: events, commands, policies, aggregates with their invariants, contexts mapped to services and repos.
- **Ready slices**: the thinnest outcomes an actor can see, ordered walking skeleton first, each with its rules and concrete ✅ / ❌ examples.
- **A technical plan** (`/stormroom:plan`) that reads on its own: architecture, contracts, rollout, decisions, and one brief per slice with Given/When/Then acceptance criteria.
- **Hand-off**: stories in your tracker (`/stormroom:publish`) or OpenSpec changes (`/stormroom:to-openspec`).

## Limits

- It does not replace domain experts. It makes the questions explicit and cheap to ask; the answers are still yours, or Product's.
- The agents can be wrong. Sources, the challenger, and the gates exist so that a wrong assumption shows up as a question rather than as a fact.
- It costs tokens: the full storm and plan on the bundled example cost about $18. Every agent run logs its token count.

## Further reading

- Alberto Brandolini, *Introducing EventStorming* (Leanpub).
- [EventStorming glossary and cheat sheet](https://github.com/ddd-crew/eventstorming-glossary-cheat-sheet) by the DDD Crew.
