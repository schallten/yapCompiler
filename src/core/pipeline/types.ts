import type {
  Assumption,
  Constraint,
  IntentType,
  OpenQuestion,
  Requirement,
  Scope,
} from '../ir';
import type { Provider } from '../ports';

export type Mode = 'basic' | 'local' | 'byok';

export interface Clarification {
  question: string;
  answer: string;
}

export interface NormalizedInput {
  /** The cleaned original request. Stored as spec.source.text. */
  text: string;
  /** The request plus clarification answers, used for extraction. */
  textForStages: string;
  clarifications: Clarification[];
}

export interface StageContext {
  mode: Mode;
  provider?: Provider;
  model?: string;
  signal?: AbortSignal;
  promptVersion?: string;
  clarifications?: Clarification[];
  sourceText?: string;
  repoContext?: string;
}

export interface ExtractionResult {
  goal: string;
  intent_type: IntentType;
  scope: Scope;
  requirements: Requirement[];
  constraints: Constraint[];
  non_goals: string[];
  assumptions: Assumption[];
  open_questions: OpenQuestion[];
}
