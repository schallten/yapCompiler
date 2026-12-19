export function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, ' ').trim();
}

export function capitalizeFirst(value: string): string {
  if (!value) return value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}

const LEADING_POLITENESS = new RegExp(
  '^\\s*(?:(?:hi|hello|hey)[,!.]?\\s*)?' +
    '(?:please\\s+)?' +
    '(?:(?:can|could|would)\\s+you\\s+)?' +
    "(?:(?:i|we)\\s+(?:want|need|would\\s+like|'d\\s+like|'d\\s+love)\\s+(?:to\\s+)?)?" +
    "(?:help\\s+me\\s+)?",
  'i',
);

const SPLIT_ON_AND = new RegExp(
  "\\s+and\\s+(?=(?:add|build|create|fix|make|support|allow|enable|remove|update|change|write|implement|use|don'?t|do not|never|avoid|keep|no)\\b)",
  'i',
);

/** Clean up one clause of a user request without changing its meaning. */
export function cleanClause(rawClause: string): string {
  let clause = collapseWhitespace(rawClause);
  clause = clause.replace(/^[-*•]\s*/, '').replace(/^\d+[.)]\s*/, '');
  clause = clause.replace(LEADING_POLITENESS, '');
  clause = clause.replace(/[.;,]+$/, '').trim();
  return capitalizeFirst(clause);
}

const NEGATED_OR = /^(please\s+)?(do not|don'?t|never|avoid|must not|mustn'?t|should not|shouldn'?t)\s+(.+?)\s+or\s+(.+)$/i;

/** Split a request into sentences and clauses that each describe one thing. */
export function splitIntoClauses(text: string): string[] {
  const roughParts = text
    .split(/\n+|(?<=[.!?])\s+|;\s*/)
    .map((part) => part.trim())
    .filter(Boolean);

  const clauses: string[] = [];
  for (const part of roughParts) {
    // "Don't touch the database or add dependencies" means two negated constraints.
    const negatedOrMatch = part.match(NEGATED_OR);
    if (negatedOrMatch) {
      const prefix = negatedOrMatch[2];
      const firstSide = `${prefix} ${negatedOrMatch[3]}`;
      const secondSide = `${prefix} ${negatedOrMatch[4]}`;
      clauses.push(...splitIntoClauses(firstSide), ...splitIntoClauses(secondSide));
      continue;
    }

    const splitOnAnd = part.split(SPLIT_ON_AND);
    for (const andPiece of splitOnAnd) {
      const splitOnBut = andPiece.split(/\s+(?=but\s+)/i);
      for (const butPiece of splitOnBut) {
        const splitOnWithout = butPiece.split(/\s+(?=without\s+)/i);
        for (const piece of splitOnWithout) {
          const cleaned = cleanClause(piece);
          if (cleaned) clauses.push(cleaned);
        }
      }
    }
  }
  return clauses;
}

export function normalizeStatement(statement: string): string {
  let result = collapseWhitespace(statement).replace(/[.;,]+$/, '').trim();
  result = result.replace(/^(?:please\s+)?(?:don'?t|dont)\b/i, 'Do not');
  result = result.replace(/^(?:please\s+)?no\s+new\b/i, 'Do not add new');
  return capitalizeFirst(result);
}

export function dedupeStrings(values: string[]): string[] {
  const seen = new Set<string>();
  const unique: string[] = [];

  for (const value of values) {
    const key = value.trim().toLowerCase();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    unique.push(value.trim());
  }

  return unique;
}
