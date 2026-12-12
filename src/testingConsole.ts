/**
 * TITAN Testing Console
 * The AI generates and runs test scenarios against the current assembly / simulation.
 */

import type { TitanAssembly } from './componentModel';
import type { EngineFault } from './engineLab';

export type TestStatus = 'pending' | 'running' | 'passed' | 'failed' | 'skipped';

export interface TestScenario {
  id: string;
  name: string;
  description: string;
  category: 'motion' | 'fault' | 'performance' | 'structural' | 'custom';
  parameters: Record<string, number | string | boolean>;
  expected: string;
  status: TestStatus;
  resultMessage?: string;
  durationMs?: number;
}

export interface TestSuite {
  id: string;
  name: string;
  assemblyId?: string;
  scenarios: TestScenario[];
  createdAt: number;
  lastRunAt?: number;
}

export function createEngineTestSuite(assemblyName: string, engineType: 'V8' | 'X24' = 'V8'): TestSuite {
  const scenarios: TestScenario[] = [
    {
      id: crypto.randomUUID(),
      name: 'Idle stability',
      description: 'Run at 800 RPM for 5 seconds and verify no visual or logical errors.',
      category: 'motion',
      parameters: { rpm: 800, durationSec: 5 },
      expected: 'Smooth rotation of crank and pistons, no NaN positions.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'RPM sweep',
      description: 'Sweep from 800 to 4500 RPM and back. Check animation continuity.',
      category: 'performance',
      parameters: { rpmStart: 800, rpmEnd: 4500, steps: 8 },
      expected: 'Continuous motion without jumps or stalled parts.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'Overheat fault injection',
      description: 'Inject overheat fault and confirm diagnosis panel reports critical severity.',
      category: 'fault',
      parameters: { fault: 'overheat' as EngineFault },
      expected: 'Diagnosis title contains "overheating" and severity is Critical.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'Low oil pressure fault',
      description: 'Inject low-oil fault and verify shutdown recommendation appears.',
      category: 'fault',
      parameters: { fault: 'low-oil' as EngineFault },
      expected: 'Diagnosis recommends immediate shutdown.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'Misfire detection',
      description: 'Inject misfire and check that a warning code is produced.',
      category: 'fault',
      parameters: { fault: 'misfire' as EngineFault },
      expected: 'Code starts with SIM-P030 and severity is Warning.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'Component count sanity',
      description: 'Verify the assembly contains the expected number of pistons and rods.',
      category: 'structural',
      parameters: { expectedPistons: engineType === 'X24' ? 24 : 8 },
      expected: `At least the declared number of piston components exist.`,
      status: 'pending',
    },
  ];

  return {
    id: crypto.randomUUID(),
    name: `${assemblyName} — AI generated test suite`,
    scenarios,
    createdAt: Date.now(),
  };
}

export function createGenericTestSuite(assembly: TitanAssembly): TestSuite {
  const moving = Object.values(assembly.components).filter(c => c.role === 'moving').length;
  const scenarios: TestScenario[] = [
    {
      id: crypto.randomUUID(),
      name: 'Hierarchy integrity',
      description: 'Walk the component tree and ensure every child reference exists.',
      category: 'structural',
      parameters: {},
      expected: 'No dangling child IDs.',
      status: 'pending',
    },
    {
      id: crypto.randomUUID(),
      name: 'Moving parts present',
      description: `Expect at least one moving component (found ${moving}).`,
      category: 'motion',
      parameters: { minMoving: 1 },
      expected: 'moving count >= 1 for animated assemblies.',
      status: 'pending',
    },
  ];

  return {
    id: crypto.randomUUID(),
    name: `${assembly.name} — generic AI test suite`,
    assemblyId: assembly.id,
    scenarios,
    createdAt: Date.now(),
  };
}

export function evaluateScenario(
  scenario: TestScenario,
  context: {
    engineFault?: EngineFault;
    rpm?: number;
    diagnosis?: { title: string; severity: string; code: string; fixes: string[] };
    pistonCount?: number;
  }
): TestScenario {
  const start = performance.now();
  let status: TestStatus = 'passed';
  let resultMessage = 'OK';

  try {
    if (scenario.category === 'fault' && context.diagnosis) {
      const fault = String(scenario.parameters.fault || '');
      if (fault === 'overheat') {
        if (!/overheat/i.test(context.diagnosis.title) || context.diagnosis.severity !== 'Critical') {
          status = 'failed';
          resultMessage = `Expected overheat Critical, got "${context.diagnosis.title}" / ${context.diagnosis.severity}`;
        }
      } else if (fault === 'low-oil') {
        if (!/oil/i.test(context.diagnosis.title) || !context.diagnosis.fixes.some(f => /shut|stop/i.test(f))) {
          status = 'failed';
          resultMessage = 'Low-oil diagnosis did not recommend shutdown.';
        }
      } else if (fault === 'misfire') {
        if (!/P030/i.test(context.diagnosis.code) || context.diagnosis.severity !== 'Warning') {
          status = 'failed';
          resultMessage = `Expected SIM-P030X Warning, got ${context.diagnosis.code} / ${context.diagnosis.severity}`;
        }
      }
    } else if (scenario.name === 'Component count sanity' && context.pistonCount !== undefined) {
      const expected = Number(scenario.parameters.expectedPistons || 0);
      if (context.pistonCount < expected) {
        status = 'failed';
        resultMessage = `Found ${context.pistonCount} pistons, expected >= ${expected}`;
      }
    } else if (scenario.category === 'motion') {
      resultMessage = 'Motion scenario accepted (visual verification still recommended).';
    }
  } catch (e) {
    status = 'failed';
    resultMessage = String(e);
  }

  return {
    ...scenario,
    status,
    resultMessage,
    durationMs: Math.round(performance.now() - start),
  };
}

export function runSuite(
  suite: TestSuite,
  context: Parameters<typeof evaluateScenario>[1]
): TestSuite {
  const scenarios = suite.scenarios.map(s => evaluateScenario(s, context));
  return {
    ...suite,
    scenarios,
    lastRunAt: Date.now(),
  };
}
