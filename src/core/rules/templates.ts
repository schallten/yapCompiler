import type { IntentType } from '../ir';

export interface TaskTemplate {
  title: string;
  detail: string;
  priority: 'high' | 'medium' | 'low';
  criterion: string;
  verify: 'manual' | 'test' | 'command';
  command?: string;
}

export interface RiskTemplate {
  risk: string;
  mitigation: string;
}

export interface IntentTemplate {
  tasks: TaskTemplate[];
  risks: RiskTemplate[];
}

/**
 * Basic-mode task and risk templates.
 * Text templates are filled with the extracted goal; they never call a model.
 */
export const INTENT_TEMPLATES: Record<IntentType, IntentTemplate> = {
  feature: {
    tasks: [
      {
        title: 'Review the existing code related to the request',
        detail: 'Find the files and conventions the new feature should fit into: {goal}.',
        priority: 'high',
        criterion: 'Relevant existing code and project conventions were reviewed.',
        verify: 'manual',
      },
      {
        title: 'Implement the requested feature',
        detail: 'Implement the change described in the requirements: {goal}.',
        priority: 'high',
        criterion: 'The requested feature works as described in the requirements.',
        verify: 'manual',
      },
      {
        title: 'Handle edge cases and error states',
        detail: 'Cover empty, invalid, and failure cases around the new behavior and show clear errors.',
        priority: 'medium',
        criterion: 'Edge cases and error states are handled without crashes.',
        verify: 'manual',
      },
      {
        title: 'Add or update tests',
        detail: 'Add tests for the new behavior and keep the existing test suite passing.',
        priority: 'medium',
        criterion: 'Automated tests cover the new behavior and pass.',
        verify: 'test',
      },
      {
        title: 'Run the project checks',
        detail: 'Run the type checker, linter, and test suite; fix anything the change broke.',
        priority: 'low',
        criterion: 'Type checks, lint, and the project test suite pass.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'The new feature may conflict with existing behavior or assumptions.',
        mitigation: 'Check related code paths and run existing tests before finishing.',
      },
      {
        risk: 'Edge cases may be missed because the request is high-level.',
        mitigation: 'List the main inputs and failure cases, then verify each one.',
      },
    ],
  },
  bugfix: {
    tasks: [
      {
        title: 'Reproduce the bug',
        detail: 'Reproduce the reported problem with a minimal test or clear manual steps: {goal}.',
        priority: 'high',
        criterion: 'The bug is reproduced reliably before changing code.',
        verify: 'manual',
      },
      {
        title: 'Find the root cause',
        detail: 'Trace the failing path and identify why it happens instead of patching the symptom.',
        priority: 'high',
        criterion: 'The root cause of the bug is identified.',
        verify: 'manual',
      },
      {
        title: 'Implement the fix',
        detail: 'Apply the smallest fix that addresses the root cause: {goal}.',
        priority: 'high',
        criterion: 'The reported problem no longer occurs.',
        verify: 'manual',
      },
      {
        title: 'Add a regression test',
        detail: 'Add a test that fails before the fix and passes after it.',
        priority: 'medium',
        criterion: 'A regression test covers the bug and passes.',
        verify: 'test',
      },
      {
        title: 'Verify related behavior',
        detail: 'Run the test suite and check related flows for regressions.',
        priority: 'low',
        criterion: 'Existing tests and related flows still work.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'The fix may address the symptom while leaving the root cause in place.',
        mitigation: 'Write a failing reproduction first and confirm the cause before editing.',
      },
      {
        risk: 'The change may break related behavior.',
        mitigation: 'Run the full test suite and check nearby code paths.',
      },
    ],
  },
  performance: {
    tasks: [
      {
        title: 'Measure a baseline',
        detail: 'Measure current performance and record the number before changing code: {goal}.',
        priority: 'high',
        criterion: 'A current performance baseline is recorded.',
        verify: 'manual',
      },
      {
        title: 'Find the main bottleneck',
        detail: 'Profile the slow path and identify the largest cost before optimizing.',
        priority: 'high',
        criterion: 'The main performance bottleneck is identified with evidence.',
        verify: 'manual',
      },
      {
        title: 'Implement the optimization',
        detail: 'Make the targeted performance change: {goal}.',
        priority: 'high',
        criterion: 'The optimization is implemented without changing required behavior.',
        verify: 'manual',
      },
      {
        title: 'Re-measure and compare',
        detail: 'Measure again with the same method and compare against the baseline.',
        priority: 'medium',
        criterion: 'The measured result improves against the baseline.',
        verify: 'manual',
      },
      {
        title: 'Check for regressions',
        detail: 'Run the test suite and verify correctness is unchanged.',
        priority: 'low',
        criterion: 'Existing tests pass and no functional regressions were found.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'Optimization without a baseline may not improve the actual bottleneck.',
        mitigation: 'Measure before and after with the same method.',
      },
      {
        risk: 'A faster path may change behavior or introduce subtle bugs.',
        mitigation: 'Keep the change focused and run existing tests after measuring.',
      },
    ],
  },
  refactor: {
    tasks: [
      {
        title: 'Map the current structure',
        detail: 'Read the code being changed and note its public behavior and callers: {goal}.',
        priority: 'high',
        criterion: 'The current structure and external behavior are understood.',
        verify: 'manual',
      },
      {
        title: 'Refactor in small steps',
        detail: 'Make the structural change in reviewable steps: {goal}.',
        priority: 'high',
        criterion: 'The code is restructured as requested without behavior changes.',
        verify: 'manual',
      },
      {
        title: 'Update callers and imports',
        detail: 'Update every place affected by the refactor and remove dead code.',
        priority: 'medium',
        criterion: 'All callers and imports are updated and no dead references remain.',
        verify: 'manual',
      },
      {
        title: 'Verify behavior is unchanged',
        detail: 'Run the test suite and check the main flows touched by the refactor.',
        priority: 'medium',
        criterion: 'Existing tests pass and external behavior is unchanged.',
        verify: 'test',
      },
      {
        title: 'Run the project checks',
        detail: 'Run type checking, linting, and tests.',
        priority: 'low',
        criterion: 'Type checks, lint, and tests pass.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'The refactor may accidentally change behavior.',
        mitigation: 'Prioritize small steps and rely on existing tests between steps.',
      },
      {
        risk: 'Hidden callers may be missed.',
        mitigation: 'Search for all references before renaming or moving code.',
      },
    ],
  },
  design: {
    tasks: [
      {
        title: 'Review existing UI patterns',
        detail: 'Check the current components, spacing, colors, and layout conventions: {goal}.',
        priority: 'high',
        criterion: 'Existing UI patterns and constraints were reviewed.',
        verify: 'manual',
      },
      {
        title: 'Implement the visual change',
        detail: 'Apply the requested design change consistently: {goal}.',
        priority: 'high',
        criterion: 'The UI change matches the request and stays consistent with the rest of the app.',
        verify: 'manual',
      },
      {
        title: 'Handle UI states',
        detail: 'Check loading, empty, error, disabled, and responsive states for the changed screen.',
        priority: 'medium',
        criterion: 'Loading, empty, error, and responsive states display correctly.',
        verify: 'manual',
      },
      {
        title: 'Check accessibility',
        detail: 'Verify keyboard navigation, focus states, contrast, and labels.',
        priority: 'medium',
        criterion: 'The changed UI is usable with a keyboard and has readable contrast.',
        verify: 'manual',
      },
      {
        title: 'Verify in the running app',
        detail: 'Open the app, view the change in the real layout, and check it at different sizes.',
        priority: 'low',
        criterion: 'The change is verified in the running app.',
        verify: 'manual',
      },
    ],
    risks: [
      {
        risk: 'The design change may look inconsistent with existing screens.',
        mitigation: 'Reuse existing components and design tokens where possible.',
      },
      {
        risk: 'Some screen sizes or states may be overlooked.',
        mitigation: 'Check the main states and at least one narrow and one wide screen.',
      },
    ],
  },
  infra: {
    tasks: [
      {
        title: 'Inspect the current setup',
        detail: 'Review current configuration, scripts, and environment variables: {goal}.',
        priority: 'high',
        criterion: 'The current configuration and affected files are understood.',
        verify: 'manual',
      },
      {
        title: 'Update the infrastructure or configuration',
        detail: 'Make the requested infrastructure change: {goal}.',
        priority: 'high',
        criterion: 'The configuration change is applied and matches the request.',
        verify: 'manual',
      },
      {
        title: 'Document required configuration',
        detail: 'Record new or changed environment variables and setup steps.',
        priority: 'medium',
        criterion: 'New configuration and setup steps are documented.',
        verify: 'manual',
      },
      {
        title: 'Test in a clean environment',
        detail: 'Run the setup or deployment flow from a clean state and fix failures.',
        priority: 'medium',
        criterion: 'The setup or deployment flow works in a clean environment.',
        verify: 'manual',
      },
      {
        title: 'Verify the rollback path',
        detail: 'Confirm how to undo or recover from the change.',
        priority: 'low',
        criterion: 'A rollback or recovery step is documented and verified.',
        verify: 'manual',
      },
    ],
    risks: [
      {
        risk: 'Configuration may work locally but fail in a clean environment.',
        mitigation: 'Test from a clean state with documented setup steps.',
      },
      {
        risk: 'A deployment change may be hard to undo.',
        mitigation: 'Identify the rollback path before applying the change.',
      },
    ],
  },
  test: {
    tasks: [
      {
        title: 'Identify what to test',
        detail: 'List the behavior, inputs, and edge cases to cover: {goal}.',
        priority: 'high',
        criterion: 'The behavior and edge cases to cover are listed.',
        verify: 'manual',
      },
      {
        title: 'Write the tests',
        detail: 'Add the requested tests using the project test framework: {goal}.',
        priority: 'high',
        criterion: 'The new tests cover the requested behavior and edge cases.',
        verify: 'test',
      },
      {
        title: 'Run tests and fix failures',
        detail: 'Run the test suite and fix any failing tests or broken assumptions.',
        priority: 'medium',
        criterion: 'The full test suite passes.',
        verify: 'test',
      },
      {
        title: 'Check coverage of the requested areas',
        detail: 'Confirm the important paths requested by the user are covered.',
        priority: 'low',
        criterion: 'The requested areas are covered by passing tests.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'Tests may only cover the happy path.',
        mitigation: 'Add at least one failure or edge case for each behavior.',
      },
      {
        risk: 'Tests may be flaky or depend on shared state.',
        mitigation: 'Keep each test isolated and repeatable.',
      },
    ],
  },
  docs: {
    tasks: [
      {
        title: 'Outline the documentation',
        detail: 'Decide what the reader needs to know and where it belongs: {goal}.',
        priority: 'high',
        criterion: 'The documentation outline covers the requested topic.',
        verify: 'manual',
      },
      {
        title: 'Write or update the documentation',
        detail: 'Write clear, concise documentation that matches the current project: {goal}.',
        priority: 'high',
        criterion: 'The documentation is written and matches the current project.',
        verify: 'manual',
      },
      {
        title: 'Verify commands and examples',
        detail: 'Run every command and check every code example in the docs.',
        priority: 'medium',
        criterion: 'All commands and examples in the documentation are accurate.',
        verify: 'manual',
      },
      {
        title: 'Link the documentation',
        detail: 'Add links from the README or other places readers will look.',
        priority: 'low',
        criterion: 'The documentation is linked where readers will find it.',
        verify: 'manual',
      },
    ],
    risks: [
      {
        risk: 'Documentation may drift from actual behavior.',
        mitigation: 'Verify commands and examples against the current code.',
      },
      {
        risk: 'Docs may be hard to find.',
        mitigation: 'Link the new or updated docs from the README.',
      },
    ],
  },
  unclear: {
    tasks: [
      {
        title: 'Clarify the desired outcome',
        detail: 'Ask the requester what should change and what success looks like: {goal}.',
        priority: 'high',
        criterion: 'The desired outcome and success condition are clear.',
        verify: 'manual',
      },
      {
        title: 'Inspect the relevant part of the project',
        detail: 'Find the code or docs most likely related to the request.',
        priority: 'medium',
        criterion: 'The relevant part of the project has been identified.',
        verify: 'manual',
      },
      {
        title: 'Make the smallest useful change',
        detail: 'Implement only what is clearly requested once the outcome is clear.',
        priority: 'medium',
        criterion: 'The requested change is implemented.',
        verify: 'manual',
      },
      {
        title: 'Verify the change',
        detail: 'Run checks or manually confirm the change works as intended.',
        priority: 'low',
        criterion: 'The change is verified and existing tests pass.',
        verify: 'test',
      },
    ],
    risks: [
      {
        risk: 'Building the wrong thing because the request is unclear.',
        mitigation: 'Resolve the blocking question before making large changes.',
      },
    ],
  },
};

export const DEFAULT_ASSUMPTIONS: Record<IntentType, string> = {
  feature: 'The new feature should follow the existing project conventions and reuse its current stack.',
  bugfix: 'The reported bug can be reproduced in the current codebase.',
  performance: 'A measurable baseline or target exists for the performance change.',
  refactor: 'External behavior should stay unchanged by the refactor.',
  design: 'Existing design system components and styles should be reused where possible.',
  infra: 'The target environment is the one already configured by the project.',
  test: 'The project uses its existing test framework and conventions.',
  docs: 'Documentation should match the current project structure and commands.',
  unclear: 'The request needs clarification before a large change is made.',
};
