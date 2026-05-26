import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

import { checkSpan } from "../src/rules.js";
import { validate, validateSpans } from "../src/validate.js";
import type { OtlpExport, OtlpSpan } from "../src/types.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const readFixture = (name: string): OtlpExport =>
  JSON.parse(readFileSync(`${here}/../fixtures/${name}`, "utf8")) as OtlpExport;

describe("validate", () => {
  it("returns ok=true for a fully-conforming export", () => {
    const r = validate(readFixture("valid-spans.json"));
    expect(r.ok).toBe(true);
    expect(r.spans).toBe(2);
    expect(r.counts.errors).toBe(0);
    expect(r.findings).toEqual([]);
  });

  it("reports missing-provider-name as error", () => {
    const r = validate(readFixture("dirty-spans.json"));
    expect(r.ok).toBe(false);
    const ids = r.findings.map((f) => f.ruleId);
    expect(ids).toContain("missing-provider-name");
    expect(ids).toContain("unknown-operation-name");
    expect(ids).toContain("legacy-token-attribute");
    expect(ids).toContain("missing-usage-input-tokens");
    expect(ids).toContain("missing-usage-output-tokens");
    expect(ids).toContain("negative-token-count");
    expect(ids).toContain("unexpected-span-kind");
  });

  it("walks resourceSpans/scopeSpans/spans, assigning a flat spanIndex", () => {
    const env: OtlpExport = {
      resourceSpans: [
        { scopeSpans: [{ spans: [span("a"), span("b")] }] },
        { scopeSpans: [{ spans: [span("c")] }, { spans: [span("d")] }] }
      ]
    };
    const r = validate(env);
    expect(r.spans).toBe(4);
    const indexes = r.findings.map((f) => f.spanIndex);
    expect(new Set(indexes)).toEqual(new Set([0, 1, 2, 3]));
  });

  it("treats an empty envelope as 0 spans, ok=true", () => {
    expect(validate({}).ok).toBe(true);
    expect(validate({}).spans).toBe(0);
    expect(validate({ resourceSpans: [] }).spans).toBe(0);
    expect(validate({ resourceSpans: [{ scopeSpans: [{}] }] }).spans).toBe(0);
  });

  it("skip filters out the named rule ids", () => {
    const r = validate(readFixture("dirty-spans.json"), {
      skip: ["legacy-token-attribute", "unexpected-span-kind"]
    });
    const ids = r.findings.map((f) => f.ruleId);
    expect(ids).not.toContain("legacy-token-attribute");
    expect(ids).not.toContain("unexpected-span-kind");
    expect(ids).toContain("missing-provider-name");
  });

  it("counts errors/warnings/infos", () => {
    const r = validate(readFixture("dirty-spans.json"));
    expect(r.counts.errors).toBeGreaterThan(0);
    expect(r.counts.warnings).toBeGreaterThan(0);
    expect(r.counts.errors + r.counts.warnings + r.counts.infos).toBe(r.findings.length);
  });
});

describe("validateSpans", () => {
  it("accepts a flat span array", () => {
    const r = validateSpans([
      {
        name: "chat gpt-4o-mini",
        kind: 3,
        attributes: [
          { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
          { key: "gen_ai.operation.name", value: { stringValue: "chat" } },
          { key: "gen_ai.request.model", value: { stringValue: "gpt-4o-mini" } },
          { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
          { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } }
        ]
      }
    ]);
    expect(r.ok).toBe(true);
    expect(r.spans).toBe(1);
  });

  it("forwards skip", () => {
    const r = validateSpans([{ name: "foo" }], { skip: ["missing-provider-name"] });
    const ids = r.findings.map((f) => f.ruleId);
    expect(ids).not.toContain("missing-provider-name");
    expect(ids).toContain("missing-operation-name");
  });
});

describe("checkSpan", () => {
  it("flags negative output_tokens", () => {
    const findings = checkSpan(
      {
        attributes: [
          { key: "gen_ai.provider.name", value: { stringValue: "anthropic" } },
          { key: "gen_ai.operation.name", value: { stringValue: "chat" } },
          { key: "gen_ai.request.model", value: { stringValue: "claude" } },
          { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
          { key: "gen_ai.usage.output_tokens", value: { intValue: "-1" } }
        ]
      },
      0
    );
    const negs = findings.filter((f) => f.ruleId === "negative-token-count");
    expect(negs).toHaveLength(1);
    expect(negs[0].attribute).toBe("gen_ai.usage.output_tokens");
  });

  it("accepts intValue or doubleValue for token counts", () => {
    const findings = checkSpan(
      {
        attributes: [
          { key: "gen_ai.provider.name", value: { stringValue: "anthropic" } },
          { key: "gen_ai.operation.name", value: { stringValue: "chat" } },
          { key: "gen_ai.request.model", value: { stringValue: "claude" } },
          { key: "gen_ai.usage.input_tokens", value: { doubleValue: 12 } },
          { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } }
        ]
      },
      0
    );
    expect(findings.filter((f) => f.ruleId === "missing-usage-input-tokens")).toHaveLength(0);
  });

  it("emits span-name-mismatch at info severity when convention is violated", () => {
    const findings = checkSpan(
      {
        name: "openai.chat",
        kind: 3,
        attributes: [
          { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
          { key: "gen_ai.operation.name", value: { stringValue: "chat" } },
          { key: "gen_ai.request.model", value: { stringValue: "gpt-4o-mini" } },
          { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
          { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } }
        ]
      },
      0
    );
    const mismatch = findings.filter((f) => f.ruleId === "span-name-mismatch");
    expect(mismatch).toHaveLength(1);
    expect(mismatch[0].severity).toBe("info");
  });

  it("accepts INTERNAL (1) kind without warning", () => {
    const findings = checkSpan(
      {
        kind: 1,
        attributes: [
          { key: "gen_ai.provider.name", value: { stringValue: "openai" } },
          { key: "gen_ai.operation.name", value: { stringValue: "execute_tool" } },
          { key: "gen_ai.request.model", value: { stringValue: "gpt-4o" } },
          { key: "gen_ai.usage.input_tokens", value: { intValue: "10" } },
          { key: "gen_ai.usage.output_tokens", value: { intValue: "5" } }
        ]
      },
      0
    );
    expect(findings.filter((f) => f.ruleId === "unexpected-span-kind")).toHaveLength(0);
  });

  it("warns on unexpected kind", () => {
    const findings = checkSpan({ kind: 5 }, 0);
    expect(findings.map((f) => f.ruleId)).toContain("unexpected-span-kind");
  });

  it("includes spanName in finding when present", () => {
    const [first] = checkSpan({ name: "bare-span" }, 0);
    expect(first.spanName).toBe("bare-span");
  });
});

function span(suffix: string): OtlpSpan {
  return {
    name: `span-${suffix}`,
    kind: 3,
    attributes: [{ key: "x", value: { stringValue: "y" } }]
  };
}
