#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { validate } from "./validate.js";
import type { OtlpExport, RuleId, ValidateReport } from "./types.js";

interface Args {
  input?: string;
  out?: string;
  summary: boolean;
  skip: RuleId[];
  strict: boolean;
  help: boolean;
}

const KNOWN_RULES: RuleId[] = [
  "missing-provider-name",
  "missing-operation-name",
  "unknown-operation-name",
  "missing-request-model",
  "missing-usage-input-tokens",
  "missing-usage-output-tokens",
  "legacy-token-attribute",
  "unexpected-span-kind",
  "span-name-mismatch",
  "negative-token-count"
];

function parseArgs(argv: string[]): Args {
  const args: Args = { summary: false, skip: [], strict: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "-h" || a === "--help") args.help = true;
    else if (a === "--summary") args.summary = true;
    else if (a === "--strict") args.strict = true;
    else if (a === "--out") args.out = argv[++i];
    else if (a === "--skip") {
      const v = argv[++i];
      if (!v) throw new Error("--skip requires a comma-separated rule list");
      for (const rule of v.split(",").map((s) => s.trim()).filter(Boolean)) {
        if (!KNOWN_RULES.includes(rule as RuleId)) {
          throw new Error(`unknown rule "${rule}" (known: ${KNOWN_RULES.join(", ")})`);
        }
        args.skip.push(rule as RuleId);
      }
    } else if (!a.startsWith("-")) args.input = a;
    else throw new Error(`Unknown option: ${a}`);
  }
  return args;
}

const HELP = `otel-genai-validate — validate OTLP/JSON GenAI spans against the semantic conventions

Usage:
  otel-genai-validate <export.json> [--summary] [--strict] [--skip rule,rule] [--out report.json]

Input:
  An OTLP/JSON export file (the shape produced by the OTel Collector file exporter or
  any OTLP/JSON encoder): { "resourceSpans": [ { "scopeSpans": [ { "spans": [...] } ] } ] }.

Output:
  By default writes a JSON report to stdout (or --out FILE). With --summary, prints a
  one-line human-readable count instead. Exit code is non-zero when any error-severity
  finding is produced, or when --strict is set and any warning/info is produced.

Rules:
  ${KNOWN_RULES.join(", ")}`;

function formatSummary(report: ValidateReport): string {
  const { spans, counts } = report;
  return `${spans} span${spans === 1 ? "" : "s"} — ${counts.errors} error${counts.errors === 1 ? "" : "s"}, ${counts.warnings} warning${counts.warnings === 1 ? "" : "s"}, ${counts.infos} info${counts.infos === 1 ? "" : "s"} (${report.ok ? "ok" : "fail"})`;
}

export function run(argv: string[]): number {
  let args: Args;
  try {
    args = parseArgs(argv);
  } catch (e) {
    process.stderr.write(`${(e as Error).message}\n`);
    return 2;
  }
  if (args.help || !args.input) {
    process.stdout.write(`${HELP}\n`);
    return args.help ? 0 : 2;
  }

  let payload: OtlpExport;
  try {
    payload = JSON.parse(readFileSync(args.input, "utf8")) as OtlpExport;
  } catch (e) {
    process.stderr.write(`error reading input: ${(e as Error).message}\n`);
    return 2;
  }

  const report = validate(payload, { skip: args.skip });

  if (args.summary) {
    process.stdout.write(`${formatSummary(report)}\n`);
  } else {
    const json = JSON.stringify(report, null, 2);
    if (args.out) writeFileSync(args.out, `${json}\n`, "utf8");
    else process.stdout.write(`${json}\n`);
  }

  if (!report.ok) return 1;
  if (args.strict && (report.counts.warnings > 0 || report.counts.infos > 0)) return 1;
  return 0;
}

const invokedDirectly =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (invokedDirectly) {
  try {
    process.exit(run(process.argv.slice(2)));
  } catch (e) {
    process.stderr.write(`fatal: ${(e as Error).message}\n`);
    process.exit(2);
  }
}
