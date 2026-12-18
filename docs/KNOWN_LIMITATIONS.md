# Remaining validation and engineering work

- Natural-language planning depends on the installed model and context window. The first generated goals may omit user requirements. The independent verifier can only prove predicates it receives. Read the proposed goals before relying on a report.
- Testing covers a controlled native edit, headless Chromium fixtures and restricted local documents. Live search, menus, dialogs, OCR targeting, multi-monitor scaling and arbitrary Windows applications need hands-on validation. Desktop focus can change during review.
- Settings are environment-backed and displayed read-only. The Electron package contains only the control center. No signed Windows installer, unattended deployment or managed model installation is provided.
- The runtime uses cooperative cancellation between calls. A hung native COM call can outlast the task limit. Session recovery reopens browser context and can lose unsaved state. An interrupted server may leave an execution marked active in the history until manually resumed in a new run.
- Memory persists measurements and historical reliability. There is no persistent plaintext semantic knowledge base or general entity linker. Cross-application linkage currently covers Explorer and filesystem object identities. Raw evidence reuse is limited to same-run file reads. Audit history has no automated retention policy.
- The policy replay uses synthetic evidence. Live model task-level baselines, calibration against human-reviewed outcomes and long-running evaluation remain open.
- The safety controls require a trusted local machine, supervised approvals and an isolated account. UI permission boundaries and path checks are not a malicious-code containment system.
