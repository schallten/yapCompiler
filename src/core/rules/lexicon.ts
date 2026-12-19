import type { IntentType } from '../ir';

export interface KeywordRule {
  pattern: RegExp;
  weight: number;
}

/**
 * Keyword and verb rules for basic-mode intent classification.
 * The highest total score wins; ties use INTENT_TIE_ORDER.
 */
export const INTENT_RULES: Record<Exclude<IntentType, 'unclear'>, KeywordRule[]> = {
  bugfix: [
    { pattern: /\bfix(?:es|ed|ing)?\b/i, weight: 2 },
    { pattern: /\bbugs?\b/i, weight: 2 },
    { pattern: /\bbroken\b/i, weight: 2 },
    { pattern: /\bcrash(?:es|ed|ing)?\b/i, weight: 2 },
    { pattern: /\bregression\b/i, weight: 2 },
    { pattern: /\bnot working\b/i, weight: 3 },
    { pattern: /\b(?:doesn't|does not|isn't|is not) work(?:ing)?\b/i, weight: 3 },
    { pattern: /\berrors?\b/i, weight: 1 },
    { pattern: /\bissues?\b/i, weight: 1 },
    { pattern: /\bfail(?:s|ed|ing)?\b/i, weight: 2 },
    { pattern: /\bwrong\b/i, weight: 1 },
    { pattern: /\bthrows?\b/i, weight: 1 },
    { pattern: /\bglitch(?:y|es)?\b/i, weight: 1 },
  ],
  performance: [
    { pattern: /\bfaster\b/i, weight: 2 },
    { pattern: /\bspeed\s+up\b/i, weight: 2 },
    { pattern: /\bslow(?:er|ly|ness)?\b/i, weight: 2 },
    { pattern: /\bperformance\b/i, weight: 3 },
    { pattern: /\boptimi[sz](?:e|es|ed|ing|ation)\b/i, weight: 2 },
    { pattern: /\blag(?:gy|ging)?\b/i, weight: 2 },
    { pattern: /\blatency\b/i, weight: 2 },
    { pattern: /\bload\s+time\b/i, weight: 2 },
    { pattern: /\bstartup\s+time\b/i, weight: 2 },
    { pattern: /\bmemory\s+usage\b/i, weight: 2 },
    { pattern: /\bbottleneck\b/i, weight: 2 },
    { pattern: /\bbundle\s+size\b/i, weight: 2 },
    { pattern: /\bquick(?:er|ly)?\b/i, weight: 1 },
  ],
  refactor: [
    { pattern: /\brefactor(?:ing)?\b/i, weight: 3 },
    { pattern: /\bclean\s*up\b/i, weight: 2 },
    { pattern: /\brestructur(?:e|ing)\b/i, weight: 2 },
    { pattern: /\breorgani[sz](?:e|ing)\b/i, weight: 2 },
    { pattern: /\bsimplif(?:y|ied|ying)\b/i, weight: 2 },
    { pattern: /\brenam(?:e|ing)\b/i, weight: 2 },
    { pattern: /\btechnical\s+debt\b/i, weight: 2 },
    { pattern: /\bmodulari[sz](?:e|ing)\b/i, weight: 2 },
    { pattern: /\bcode\s+quality\b/i, weight: 2 },
    { pattern: /\bduplicat(?:e|ed|ion)\b/i, weight: 1 },
  ],
  design: [
    { pattern: /\bdesign\b/i, weight: 2 },
    { pattern: /\bredesign\b/i, weight: 3 },
    { pattern: /\bui\b/i, weight: 2 },
    { pattern: /\bux\b/i, weight: 2 },
    { pattern: /\bstyl(?:e|es|ing)\b/i, weight: 1 },
    { pattern: /\blayout\b/i, weight: 1 },
    { pattern: /\bcolou?rs?\b/i, weight: 1 },
    { pattern: /\bthemes?\b/i, weight: 1 },
    { pattern: /\bfonts?\b/i, weight: 1 },
    { pattern: /\btypography\b/i, weight: 1 },
    { pattern: /\bdark\s+mode\b/i, weight: 1 },
    { pattern: /\blanding\s+page\b/i, weight: 1 },
    { pattern: /\bresponsive\b/i, weight: 1 },
    { pattern: /\bvisual\b/i, weight: 1 },
  ],
  infra: [
    { pattern: /\bdeploy(?:ment|ing)?\b/i, weight: 3 },
    { pattern: /\bdocker(?:ize|file)?\b/i, weight: 2 },
    { pattern: /\bgithub\s+actions\b/i, weight: 2 },
    { pattern: /\bci\/cd\b/i, weight: 3 },
    { pattern: /\bci\b/i, weight: 1 },
    { pattern: /\bpipeline\b/i, weight: 1 },
    { pattern: /\bhosting\b/i, weight: 2 },
    { pattern: /\bkubernetes\b/i, weight: 2 },
    { pattern: /\bterraform\b/i, weight: 2 },
    { pattern: /\binfrastructure\b/i, weight: 2 },
    { pattern: /\bnginx\b/i, weight: 1 },
    { pattern: /\benvironment\s+variables?\b/i, weight: 2 },
    { pattern: /\bmigrat(?:e|ion)\b/i, weight: 1 },
  ],
  test: [
    { pattern: /\bunit\s+tests?\b/i, weight: 3 },
    { pattern: /\bintegration\s+tests?\b/i, weight: 3 },
    { pattern: /\be2e\b/i, weight: 2 },
    { pattern: /\bend-to-end\b/i, weight: 2 },
    { pattern: /\bcoverage\b/i, weight: 2 },
    { pattern: /\bplaywright\b/i, weight: 2 },
    { pattern: /\bjest\b/i, weight: 2 },
    { pattern: /\bvitest\b/i, weight: 2 },
    { pattern: /\bcypress\b/i, weight: 2 },
    { pattern: /\badd\s+(?:some\s+)?tests?\b/i, weight: 3 },
    { pattern: /\bwrite\s+(?:some\s+)?tests?\b/i, weight: 3 },
    { pattern: /\btests?\b/i, weight: 1 },
    { pattern: /\btesting\b/i, weight: 1 },
  ],
  docs: [
    { pattern: /\bdocumentation\b/i, weight: 3 },
    { pattern: /\bdocs\b/i, weight: 2 },
    { pattern: /\breadme\b/i, weight: 3 },
    { pattern: /\bchangelog\b/i, weight: 2 },
    { pattern: /\bguide\b/i, weight: 1 },
    { pattern: /\btutorial\b/i, weight: 1 },
    { pattern: /\bcomments?\b/i, weight: 1 },
    { pattern: /\bdocstrings?\b/i, weight: 1 },
    { pattern: /\bjsdoc\b/i, weight: 1 },
  ],
  feature: [
    { pattern: /\badd\b/i, weight: 3 },
    { pattern: /\bbuild\b/i, weight: 2 },
    { pattern: /\bcreate\b/i, weight: 2 },
    { pattern: /\bimplement\b/i, weight: 3 },
    { pattern: /\bsupport\b/i, weight: 2 },
    { pattern: /\ballow\b/i, weight: 2 },
    { pattern: /\benable\b/i, weight: 2 },
    { pattern: /\bintroduce\b/i, weight: 2 },
    { pattern: /\bintegrate\b/i, weight: 2 },
    { pattern: /\bnew\s+feature\b/i, weight: 2 },
    { pattern: /\b(?:i|we)\s+(?:want|need)\b/i, weight: 1 },
  ],
};

export const INTENT_TIE_ORDER: Array<Exclude<IntentType, 'unclear'>> = [
  'bugfix',
  'performance',
  'refactor',
  'test',
  'docs',
  'design',
  'infra',
  'feature',
];

export const REQUEST_VERBS = [
  'add',
  'build',
  'create',
  'implement',
  'support',
  'enable',
  'introduce',
  'integrate',
  'fix',
  'update',
  'change',
  'remove',
  'refactor',
  'improve',
  'optimi[sz]e',
  'replace',
  'move',
  'rename',
  'write',
  'document',
  'test',
];

/** Words that turn a clause into a constraint rather than a requirement. */
export const MUST_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:must|has to|have to|needs? to|is required to|make sure|ensure|always|only)\b/i,
  /\b(?:must|has to|have to|is required to|make sure|ensure)\b/i,
];

export const PREFER_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:prefer|ideally|would be nice|it would be nice|nice to have|try to|if possible)\b/i,
  /\b(?:prefer|would be nice|if possible|ideally)\b/i,
];

export const MUST_NOT_PATTERNS: RegExp[] = [
  /^(?:please\s+)?(?:do not|don'?t|never|avoid|must not|mustn'?t|should not|shouldn'?t|no\b|without\b)\b/i,
  /\b(?:do not|don'?t|must not|mustn'?t|should not|shouldn'?t|never\s+(?:change|touch|modify|remove|add|use|break))\b/i,
  /\b(?:make sure not to|be careful not to)\b/i,
];

export const PRIORITY_SHOULD_PATTERNS: RegExp[] = [
  /\b(?:should|would like|want|prefer|ideally)\b/i,
];

export const PRIORITY_COULD_PATTERNS: RegExp[] = [
  /\b(?:could|maybe|nice to have|if possible|optional)\b/i,
];
