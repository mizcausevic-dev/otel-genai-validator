import { checkSpan } from "./rules.js";
import type {
  Finding,
  OtlpExport,
  OtlpSpan,
  RuleId,
  ValidateOptions,
  ValidateReport
} from "./types.js";

/**
 * Walk an OTLP/JSON export envelope (resourceSpans → scopeSpans → spans),
 * apply the GenAI semconv rules to every span, and aggregate findings.
 *
 * Pure: no I/O. Pass any subset of the envelope (e.g. just `{ resourceSpans: [...] }`
 * after `JSON.parse`-ing an OTLP file).
 */
export function validate(input: OtlpExport, opts: ValidateOptions = {}): ValidateReport {
  const skip = new Set<RuleId>(opts.skip ?? []);
  const findings: Finding[] = [];
  let spanIndex = 0;

  for (const rs of input.resourceSpans ?? []) {
    for (const ss of rs.scopeSpans ?? []) {
      for (const span of ss.spans ?? []) {
        for (const f of checkSpan(span, spanIndex)) {
          if (!skip.has(f.ruleId)) findings.push(f);
        }
        spanIndex += 1;
      }
    }
  }

  return summarize(spanIndex, findings);
}

/**
 * Validate an already-flattened array of spans. Useful when consumers have
 * unwrapped the envelope themselves (e.g. collector receivers, in-memory exporters).
 */
export function validateSpans(spans: OtlpSpan[], opts: ValidateOptions = {}): ValidateReport {
  const skip = new Set<RuleId>(opts.skip ?? []);
  const findings: Finding[] = [];
  spans.forEach((span, i) => {
    for (const f of checkSpan(span, i)) {
      if (!skip.has(f.ruleId)) findings.push(f);
    }
  });
  return summarize(spans.length, findings);
}

function summarize(spans: number, findings: Finding[]): ValidateReport {
  let errors = 0;
  let warnings = 0;
  let infos = 0;
  for (const f of findings) {
    if (f.severity === "error") errors += 1;
    else if (f.severity === "warning") warnings += 1;
    else infos += 1;
  }
  return { spans, findings, counts: { errors, warnings, infos }, ok: errors === 0 };
}
