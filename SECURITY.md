# Security Policy

`otel-genai-validator` is a pure-transform library and CLI: it reads an OTLP/JSON file (or in-memory object), checks span attributes against the OTel GenAI semantic conventions, and emits a finding report. There is no network listener, no remote fetch, and no execution of user-supplied code paths.

The input may, however, contain PII or prompt content from your traces. The validator does not log span attribute values to stdout — only attribute *keys* and short type-shape descriptions — but be deliberate about where you store the input file and the report.

## Supported versions

Only the latest tagged release is supported.

## Reporting a vulnerability

Please use GitHub Security Advisories for private disclosure:

- [Open a security advisory](https://github.com/mizcausevic-dev/otel-genai-validator/security/advisories/new)

Do not file public issues for security reports.
