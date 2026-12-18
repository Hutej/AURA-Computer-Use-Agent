# Model configuration

Choose an installed Ollama tag using ollama list. Set LLM_PROVIDER=ollama, LLM_MODEL to that tag and LLM_BASE_URL=http://localhost:11434. Test support for JSON Schema and adequate context length. For an OpenAI-compatible chat completions service set LLM_PROVIDER=openai and provide the base including /v1 and LLM_API_KEY if required. Endpoint compatibility varies. Prefer a local endpoint.

The provider receives the instruction, capabilities, first-turn goals, recent observations, memory decisions and execution feedback. PROMPT_SUFFIX adds local guidance. Responses must parse into Plan, Action and Condition. Invalid outputs trigger bounded recovery. There is a 40-second HTTP timeout. Do not give a provider access to data it is not authorized to process.

The explicit /inspect relative-path command is a deterministic read-only diagnostic that checks existence. Ordinary language tasks require a model. AIMC, the verifier and the policy experiments do not depend on a running model.
