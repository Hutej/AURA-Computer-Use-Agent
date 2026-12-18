# Routing and permissions

The planner receives enabled adapter names and operation lists. Strict Action validation limits each operation to its adapter. Agent.provider lazily constructs one instance per adapter per execution. Every adapter supports observe, execute and close. Browser controls use the tab selected by Playwright. Desktop controls use a window handle and a UIA element from a fresh snapshot. File requests stay under AURA_ROOT.

Files supports bounded search, metadata, list, UTF-8 text, PDF text and DOCX paragraphs. Text creation is exclusive. Copy preserves the extension and verifies the output digest. Move and rename share Windows no-replace rename. No delete operation is exposed. Use relative paths with simple names. Documents larger than 2 MB, nested links, reserved names and hidden dot paths are excluded from content operations. Directory listings show at most 300 entries. The search examines at most 1,000 entries and returns at most 100 matches.

Use the files adapter for file tasks. Explorer is useful for independent observation of a folder location. UI interaction can have effects outside direct file API restrictions, so use a separate restricted Windows account.
