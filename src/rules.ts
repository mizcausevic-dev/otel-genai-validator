import type { Finding, OtlpAttribute, OtlpSpan, RuleId } from "./types.js";

const KNOWN_OPERATIONS = new Set([
  "chat",
  "generate_content",
  "text_completion",
  "embeddings",
  "retrieval",
  "execute_tool",
  "create_agent",
  "invoke_agent",
  "invoke_workflow"
]);

const SPAN_KIND_CLIENT = 3;
const SPAN_KIND_INTERNAL = 1;

interface AttrIndex {
  byKey: Map<string, OtlpAttribute>;
  strings: (key: string) => string | undefined;
  ints: (key: string) => number | undefined;
}

function indexAttrs(span: OtlpSpan): AttrIndex {
  const byKey = new Map((span.attributes ?? []).map((a) => [a.key, a] as const));
  const strings = (key: string): string | undefined => {
    const v = byKey.get(key)?.value;
    return v && "stringValue" in v ? v.stringValue : undefined;
  };
  const ints = (key: string): number | undefined => {
    const v = byKey.get(key)?.value;
    if (!v) return undefined;
    if ("intValue" in v) return Number(v.intValue);
    if ("doubleValue" in v) return v.doubleValue;
    return undefined;
  };
  return { byKey, strings, ints };
}

const finding = (
  ruleId: RuleId,
  severity: Finding["severity"],
  message: string,
  spanIndex: number,
  span: OtlpSpan,
  attribute?: string
): Finding => {
  const f: Finding = { ruleId, severity, message, spanIndex };
  if (span.name) f.spanName = span.name;
  if (attribute) f.attribute = attribute;
  return f;
};

/** Run all rules against a single span, returning every finding produced. */
export function checkSpan(span: OtlpSpan, spanIndex: number): Finding[] {
  const out: Finding[] = [];
  const a = indexAttrs(span);

  // Required: gen_ai.provider.name
  const provider = a.strings("gen_ai.provider.name");
  if (!provider) {
    out.push(
      finding(
        "missing-provider-name",
        "error",
        "gen_ai.provider.name is required (e.g. \"openai\", \"anthropic\", \"gcp.vertex_ai\")",
        spanIndex,
        span,
        "gen_ai.provider.name"
      )
    );
  }

  // Required: gen_ai.operation.name
  const operation = a.strings("gen_ai.operation.name");
  if (!operation) {
    out.push(
      finding(
        "missing-operation-name",
        "error",
        "gen_ai.operation.name is required",
        spanIndex,
        span,
        "gen_ai.operation.name"
      )
    );
  } else if (!KNOWN_OPERATIONS.has(operation)) {
    out.push(
      finding(
        "unknown-operation-name",
        "warning",
        `gen_ai.operation.name "${operation}" is not in the well-known set (${[...KNOWN_OPERATIONS].join(", ")})`,
        spanIndex,
        span,
        "gen_ai.operation.name"
      )
    );
  }

  // Conditionally required: gen_ai.request.model
  const requestModel = a.strings("gen_ai.request.model");
  if (!requestModel) {
    out.push(
      finding(
        "missing-request-model",
        "warning",
        "gen_ai.request.model is recommended when known",
        spanIndex,
        span,
        "gen_ai.request.model"
      )
    );
  }

  // Token usage: prefer current names; warn on legacy
  const inputTokens = a.ints("gen_ai.usage.input_tokens");
  const outputTokens = a.ints("gen_ai.usage.output_tokens");
  if (inputTokens === undefined) {
    out.push(
      finding(
        "missing-usage-input-tokens",
        "warning",
        "gen_ai.usage.input_tokens is recommended for billable LLM calls",
        spanIndex,
        span,
        "gen_ai.usage.input_tokens"
      )
    );
  } else if (inputTokens < 0) {
    out.push(
      finding(
        "negative-token-count",
        "error",
        `gen_ai.usage.input_tokens = ${inputTokens} (must be ≥ 0)`,
        spanIndex,
        span,
        "gen_ai.usage.input_tokens"
      )
    );
  }
  if (outputTokens === undefined) {
    out.push(
      finding(
        "missing-usage-output-tokens",
        "warning",
        "gen_ai.usage.output_tokens is recommended for billable LLM calls",
        spanIndex,
        span,
        "gen_ai.usage.output_tokens"
      )
    );
  } else if (outputTokens < 0) {
    out.push(
      finding(
        "negative-token-count",
        "error",
        `gen_ai.usage.output_tokens = ${outputTokens} (must be ≥ 0)`,
        spanIndex,
        span,
        "gen_ai.usage.output_tokens"
      )
    );
  }
  for (const legacy of ["gen_ai.usage.prompt_tokens", "gen_ai.usage.completion_tokens"]) {
    if (a.byKey.has(legacy)) {
      out.push(
        finding(
          "legacy-token-attribute",
          "warning",
          `${legacy} was renamed to gen_ai.usage.${legacy.endsWith("prompt_tokens") ? "input_tokens" : "output_tokens"}`,
          spanIndex,
          span,
          legacy
        )
      );
    }
  }

  // Span kind: CLIENT or INTERNAL
  if (span.kind !== undefined && span.kind !== SPAN_KIND_CLIENT && span.kind !== SPAN_KIND_INTERNAL) {
    out.push(
      finding(
        "unexpected-span-kind",
        "warning",
        `span kind ${span.kind} — GenAI spans are typically CLIENT (3) or INTERNAL (1)`,
        spanIndex,
        span
      )
    );
  }

  // Span name format: "{operation.name} {request.model}"
  if (span.name && operation && requestModel) {
    const expected = `${operation} ${requestModel}`;
    if (span.name !== expected) {
      out.push(
        finding(
          "span-name-mismatch",
          "info",
          `span.name "${span.name}" does not match the convention "${expected}"`,
          spanIndex,
          span
        )
      );
    }
  }

  return out;
}
