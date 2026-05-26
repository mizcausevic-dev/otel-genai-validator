# Changelog

## v0.1.0 — 2026-05-26

- Initial release: validate OpenTelemetry GenAI spans against the official [semantic conventions](https://opentelemetry.io/docs/specs/semconv/gen-ai/).
- 10 rules covering required attributes (`gen_ai.provider.name`, `gen_ai.operation.name`), recommended attributes (`gen_ai.request.model`, `gen_ai.usage.input_tokens` / `output_tokens`), legacy attribute names (`prompt_tokens` / `completion_tokens` → warning), token count sanity (≥0), span kind (CLIENT/INTERNAL), and span name format (`{operation} {model}`).
- Library API (`validate`, `validateSpans`, `checkSpan`) accepts either an OTLP/JSON envelope or a flattened span array.
- CLI (`otel-genai-validate <export.json>`) with `--summary`, `--strict`, `--skip rule,rule`, `--out report.json` flags.
- Lane #2 (GenAI / OTel observability) deepens to 4 surfaces: `llm-cost-span-exporter`, `mcp-tool-card-generator`, `agent-cards-spec` ↔ this validator.
- Node 20/22 CI (lint, typecheck, coverage, build, demo, `npm audit`), AGPL-3.0-or-later, Dependabot.
