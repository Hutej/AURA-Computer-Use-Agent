# AURA
Reliable Computer-Use Agent with Adaptive Memory Consistency

AURA is a local Windows research application. It combines a structured one-action planner, a deterministic memory controller and independent checks over native UI Automation, Chromium and a dedicated files directory. The control center uses Electron and React. FastAPI owns one execution at a time.

**Start with [Windows setup](docs/INSTALLATION_GUIDE.md)** and run `/inspect .` against an empty directory. For natural language, configure an installed Ollama model with structured output support. Try “Create hello.txt containing exactly Hello and verify the saved text.” Review each proposed change before approving. Use a disposable Windows account with synthetic data.

## Implementation status

The selected repository was empty at initial inspection. There was no code, browser controller or test suite to migrate. See the [architecture audit](docs/SYSTEM_ARCHITECTURE.md) and [known limitations](docs/KNOWN_LIMITATIONS.md). This project is under development. The [CI workflow](https://github.com/mohitgthb/AGENT-NEW/actions/workflows/check.yml) exercises PostgreSQL, real browser and native controls, scripted planner integration, policy replay and the frontend build. Live model quality and arbitrary applications need separate evaluation.

| Topic | Guides |
| --- | --- |
| Architecture | [Routing](docs/COMPUTER_USE_ARCHITECTURE.md) · [Lifecycle](docs/AGENT_WORKFLOW.md) · [API](docs/API_DOCUMENTATION.md) |
| Adapters | [Windows](docs/DESKTOP_INTERACTION.md) · [Browser](docs/BROWSER_INTERACTION.md) · [Perception](docs/OBSERVATION_AND_PERCEPTION.md) |
| Memory | [AIMC](docs/AIMC_DESIGN.md) · [Consistency](docs/MEMORY_CONSISTENCY.md) · [Database](docs/DATABASE_SCHEMA.md) |
| Operations | [Providers](docs/LLM_PROVIDER_GUIDE.md) · [Privacy](docs/SECURITY_MODEL.md) · [Tests](docs/TESTING_GUIDE.md) · [Evaluation](docs/EXPERIMENTAL_EVALUATION.md) |
