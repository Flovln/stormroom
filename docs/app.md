# The gate app

A local web page where you answer the gates and follow the session. It is a small Node server with no dependencies, started by the commands when a gate opens, on `http://127.0.0.1:4848` by default. It only answers requests from its own page: other hosts and other sites are refused.

Run it on its own with `node <plugin>/app/server.mjs` from the project folder, or `npm run demo` in this repo to browse the bundled example.

## Views

A left navigation switches views; the URL keeps the view (`#<feature>/<view>`).

| View | Content |
|---|---|
| Session | What Claude Code is doing (working, your turn, done, paused), its latest summary, whether a session is connected, then the open gate's cards |
| Chat | The conversation with the connected session |
| Workflow | Every step from Event Storming to delivery with its status, the next step highlighted, Run buttons for commands and Mark done for manual steps |
| Overview | Progress, coverage meters, session facts, Summary, Scope |
| Timeline | The timeline diagrams, click to zoom |
| Slices | Status counts, published story keys and OpenSpec changes, rules and examples, dependency graph |
| Open questions | By owner, sorted by the slices they unblock, with "Copy for Slack / email" |
| Glossary | The shared glossary, searchable, with this feature's terms marked |
| Plan review | The technical plan as section cards (below) |
| Log & tokens | Agent runs with token counts per agent, searchable decisions |

Click any ID chip (`EV3`, `S5`, `D25`, `Q33`…) to open it in a side panel with everything that references it.

## Answering cards

| Key | Effect |
|---|---|
| `1`–`9` | Choose an option (the last one is "Other…") |
| `↵` | Take the recommendation |
| `P` | Ask Product: the question stays open, owned by Product |
| `S` | Skip: the question stays open |
| `T` | Add a note, or focus the text box |
| `Tab` | Complete a glossary term in the text box |
| `←` `→` | Previous or next question |
| `⌘↵` | Send the answers |

"Accept N recommendations" and "Accept N findings" answer all at once; each card stays editable. Business questions never carry a recommendation, so that a suggested rule does not anchor your answer. Cards can preview what they ask about: a plan section, or a drafted story.

## Plan review

- Each section shows its reading time and how many items are marked "to verify". **Approve** / **Revise** answers the gate's review card for that section (a note is required to revise); outside a gate, **Mark as reviewed** tracks your progress.
- **Comments:** select text and press **Comment**, or press `C` (or a section's Comment button) to comment on the paragraph you are reading. Pick Question or Change request; drafts are sent together. Each comment stays highlighted on the text it quotes, with a pin in the margin that opens its thread; **Comments** (`M`) lists and filters them all. The connected session answers questions and edits only the commented sections, then marks each comment answered, applied or declined.
- **What changed since you reviewed it:** the app keeps a copy of what you approved. When the plan changes later, the section reopens with the differences highlighted (amber updated, green new, removed lines listed); `N` / `Shift+N` move between changes.
- **Copy for Confluence** copies the plan as formatted HTML; each diagram has a PNG download.
- Keys: `J` / `K` next and previous section, `A` approve or mark reviewed, `R` revise, `N` next change, `C` comment, `]` / `[` next and previous comment, `M` comments panel, `O` hide the outline, `⌫` back to where you were before a jump.

## Driving the session from the app

Run `/stormroom:listen <feature>` in Claude Code (any finished `storm` or `plan` also keeps listening, without spending tokens while it waits). Then:

- **Chat:** type a question or an instruction; Claude replies in the app.
- **Run:** a Workflow button sends the command to the session, which runs it as if you had typed it. Commands that need input, such as a publish container, take it inline.

A message sent while no session listens waits for the next `storm` or `plan` run. Write `stop` to end the listening.

## Diagrams

Click a diagram to open it full screen: pinch or `⌘` + scroll to zoom, drag to pan, `0` or **Fit** to reset, `Esc` to close. Diagrams are drawn with Mermaid, loaded from a CDN at a pinned version; offline, the app shows their source instead.
