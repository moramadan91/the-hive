export interface SecretFinding {
  kind: string;
  line: number;
  column: number;
}

const PATTERNS: { kind: string; pattern: RegExp }[] = [
  { kind: "private-key", pattern: /-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/g },
  { kind: "supabase-secret", pattern: /\bsb_secret_[A-Za-z0-9_-]{16,}\b/g },
  { kind: "sk-key", pattern: /\bsk-(?:[A-Za-z]+-)?[A-Za-z0-9_-]{16,}\b/g },
  {
    kind: "jwt-service-key",
    pattern: /\beyJ[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]{8,}){2}\b/g,
  },
  { kind: "aws-access-key", pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g },
];

export function findSecrets(content: string): SecretFinding[] {
  const findings: SecretFinding[] = [];
  for (const { kind, pattern } of PATTERNS) {
    pattern.lastIndex = 0;
    for (const match of content.matchAll(pattern)) {
      const index = match.index ?? 0;
      const before = content.slice(0, index);
      findings.push({
        kind,
        line: before.split("\n").length,
        column: index - before.lastIndexOf("\n"),
      });
    }
  }
  return findings.sort((a, b) => a.line - b.line || a.column - b.column);
}
