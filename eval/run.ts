import { loadCases, printReport, runGate, type EvalGate } from './lib';

const arg = process.argv[2];
const gate: EvalGate = arg === 'basic' ? 'basic' : 'replay';

const cases = loadCases();
if (cases.length === 0) {
  console.error('No eval cases found in eval/cases.');
  process.exit(1);
}

const report = await runGate(cases, gate);
printReport(report);
process.exit(report.passed ? 0 : 1);
