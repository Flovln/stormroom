# Markdown adapter

Writes stories as markdown files in the project, with Claude's own file tools. No account, no network: for teams without a tracker, for reviewing stories in a pull request, and as the template for writing a new connector.

- **Root:** `connectors.markdown.root` in the settings, relative to the project; default `stories`.
- **Container:** the folder `<root>/<key>/`. Its `README.md` holds a `# <feature name>` title and a one-line description; create both when the folder is new.
- **Existing children:** the `NNN-*.md` files in the folder (Glob). Match their titles to the drafts so nothing is written twice.
- **Create:** `<root>/<key>/<NNN>-<slug>.md`, where `NNN` is the next free three-digit number and `slug` the summary in lowercase kebab-case, at most 6 words. The item key is the path relative to the root: `<key>/<NNN>-<slug>.md`. File layout:

  ```markdown
  ---
  title: <summary>
  status: open
  labels: [<feature slug>, <repos>]
  blocked_by: []
  ---

  <description>
  ```

- **Link:** add the keys of the stories it depends on to `blocked_by`, and a `Blocked by: <links>` line at the end of the description, as relative markdown links.
- **Comment:** append a `## Plan overview` section to the folder's `README.md`.
