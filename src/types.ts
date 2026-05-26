// Validate OpenTelemetry spans against the GenAI semantic conventions.
// Attribute names track https://opentelemetry.io/docs/specs/semconv/gen-ai/
// (gen_ai.provider.name, gen_ai.request.model, gen_ai.operation.name,
// gen_ai.usage.input_tokens / output_tokens, span name format, kind = CLIENT).

/** OTLP/JSON attribute value tagged union (the subset we read). */
export type OtlpAttrValue =
  | { stringValue: string }
  | { intValue: string }
  | { doubleValue: number }
  | { boolValue: boolean };

export interface OtlpAttribute {
  key: string;
  value: OtlpAttrValue;
}

export interface OtlpSpan {
  traceId?: string;
  spanId?: string;
  name?: string;
  kind?: number;
  startTimeUnixNano?: string;
  endTimeUnixNano?: string;
  attributes?: OtlpAttribute[];
}

/** Standard OTLP/JSON envelope: { resourceSpans: [{ scopeSpans: [{ spans: [...] }] }] }. */
export interface OtlpExport {
  resourceSpans?: Array<{
    scopeSpans?: Array<{
      spans?: OtlpSpan[];
    }>;
  }>;
}

export type Severity = "error" | "warning" | "info";

export type RuleId =
  | "missing-provider-name"
  | "missing-operation-name"
  | "unknown-operation-name"
  | "missing-request-model"
  | "missing-usage-input-tokens"
  | "missing-usage-output-tokens"
  | "legacy-token-attribute"
  | "unexpected-span-kind"
  | "span-name-mismatch"
  | "negative-token-count";

export interface Finding {
  ruleId: RuleId;
  severity: Severity;
  message: string;
  /** Index of the span in the flattened scan order (resourceSpans/scopeSpans/spans). */
  spanIndex: number;
  /** The span's `name` field, when present, for human-readable context. */
  spanName?: string;
  /** The relevant attribute key, when applicable. */
  attribute?: string;
}

export interface ValidateReport {
  spans: number;
  findings: Finding[];
  counts: { errors: number; warnings: number; infos: number };
  /** True when no error-severity finding was produced. */
  ok: boolean;
}

export interface ValidateOptions {
  /** Treat each finding kind as no-report (skip it). */
  skip?: RuleId[];
}
