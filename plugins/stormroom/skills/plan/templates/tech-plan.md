# Technical plan: <Feature name>

- **Status:** DRAFT | READY
- **Version:** <n> · <YYYY-MM-DD>
- **Origin:** Event Storming session of <date>; PRD <title and link>

<!-- Self-contained: readers have no access to the Event Storming board, the glossary or the log. Write every decision and term out in full; IDs (EV3, S5, R14) may follow in parentheses for traceability. -->

## 1. Context

<3–5 lines: the problem, who it is for, the goal.>

- **In scope:** <short list>
- **Out of scope:** <short list>

## 2. Domain

| Term | Definition |
|---|---|

| Bounded context | Responsibility | Service (repo) | New or existing |
|---|---|---|---|

## 3. Architecture

<!-- One Mermaid flowchart at container level: actors, clients, services, stores, external systems, and how they integrate. -->

| Component | Repo | Responsibility | New or changed |
|---|---|---|---|

## 4. End-to-end flow

<!-- One Mermaid sequenceDiagram of the walking skeleton path. -->

**Failure and alternate paths:**

- <path: what happens>

## 5. Contracts and data

| Contract | Type | Owner | Change | Notes |
|---|---|---|---|---|

| Store | Owner | Holds | Retention | Notes |
|---|---|---|---|---|

## 6. Non-functional requirements

| Concern | Target | How |
|---|---|---|

## 7. Rollout

- **Flags:** <flag, default, who flips it>
- **Cohort and phases:** <…>
- **Migration or backfill:** <…, or none>
- **Rollback:** <…>
- **Monitoring and alerts:** <…>

## 8. Key decisions

### TD1: <decision title>

- **Decision:** <what>
- **Why:** <reason>
- **Alternatives:** <considered and rejected, with why>
- **Consequences:** <what follows>

## 9. Risks and spikes

| Risk | Impact | Mitigation |
|---|---|---|

| Spike | Question it answers | Time-box | Blocks |
|---|---|---|---|

## 10. Delivery plan

| Order | Slice | Outcome | Repos | Depends on | Release | Size | Status |
|---|---|---|---|---|---|---|---|

### Slice map: priorities, dependencies and parallel waves

<!-- Lets agents run slices in parallel. One Mermaid flowchart LR: a subgraph per wave (wave = earliest point the slice can start: wave 0 has no dependency, wave n+1 follows the latest predecessor), a node per slice (id, short name, size, repos), arrows from a slice to the slices that need it with links implied by other links left out, classDef colours by release (p0 green, v01 amber, v1 blue, later grey), and a crit class (thick border) on the critical path. No semicolon or hash in labels. -->

```mermaid
flowchart LR
  classDef p0 fill:#9be7b4,stroke:#1e8a4c,color:#000
  classDef v01 fill:#ffd99a,stroke:#b7791f,color:#000
  classDef v1 fill:#b4ceff,stroke:#2f6fde,color:#000
  classDef later fill:#e2dfd8,stroke:#8a8780,color:#000
  classDef crit stroke-width:4px,stroke:#1e5e36
  subgraph W0["Wave 0: start now"]
    S1["S1 Short name<br/>S · repo"]:::p0
  end
```

**Critical path:** <slices in order>. <the bottleneck slice and how many slices can run at once after it, and the sequential versus critical-path duration at the upper end of each size>.

| Wave | Slices that can run in parallel | Starts when | Notes for agents |
|---|---|---|---|

**Where parallel agents can collide.** <One line: branch or worktree per slice, merge in dependency order.>

| Shared code | Slices | How to avoid conflicts |
|---|---|---|

## 11. Slice briefs

### S<n>: <actor-visible outcome>

- **Release:** <v0 | v1 | later> · **Size:** S | M | L · **Depends on:** <slices, or none> · **Repos:** <repo (component)>
- **User story:** As a <actor>, I want <capability>, so that <benefit>.
- **Changes:**
  - <repo> · <component>: <what changes, not how in code>
- **Contracts and data:** <new or changed contracts and stores, or none>
- **Acceptance criteria:**
  - **R<n>: <rule>**
    - R<n>.E<n>: Given <context>, when <action>, then <outcome>.
    - R<n>.E<n>: Given <context>, when <action>, then <rejection or alternate outcome>.
- **Test approach:** <acceptance boundary (endpoint, worker, workflow) and what stays in unit tests>
- **Risks and notes:** <…, or none>
- **Terms:** <term: definition, only those this story uses>
- **Out of scope:** <…>
- **Tracking:** Jira: – · OpenSpec: –
