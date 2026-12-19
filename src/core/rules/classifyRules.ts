import type { IntentType } from '../ir';
import { INTENT_RULES, INTENT_TIE_ORDER } from './lexicon';

export function classifyWithRules(text: string): IntentType {
  const scores = new Map<string, number>();

  for (const [intent, rules] of Object.entries(INTENT_RULES)) {
    let score = 0;
    for (const rule of rules) {
      if (rule.pattern.test(text)) {
        score += rule.weight;
      }
    }
    scores.set(intent, score);
  }

  let bestIntent: IntentType = 'unclear';
  let bestScore = 0;

  for (const intent of INTENT_TIE_ORDER) {
    const score = scores.get(intent) ?? 0;
    if (score > bestScore) {
      bestIntent = intent;
      bestScore = score;
    }
  }

  return bestIntent;
}
