/**
 * TITAN AI Inspector + Testing Console panels
 * Drop these into the right-side panel of App.tsx (rightTab).
 */
import { useMemo, useState } from 'react';
import type { TitanAssembly } from './componentModel';
import { inspectAssembly, type InspectorReport } from './aiInspector';
import {
  createEngineTestSuite,
  runSuite,
  type TestSuite,
} from './testingConsole';
import { engineDiagnosis, type EngineFault } from './engineLab';

type Props = {
  assembly: TitanAssembly | null;
  engineFault: EngineFault;
  engineRpm: number;
  pistonCount?: number;
  engineType?: 'V8' | 'X24';
};

export function AiInspectorPanel({ assembly }: { assembly: TitanAssembly | null }) {
  const report: InspectorReport | null = useMemo(
    () => (assembly ? inspectAssembly(assembly) : null),
    [assembly]
  );

  if (!assembly || !report) {
    return (
      <div className="ai-panel">
        <h3>AI Inspector</h3>
        <p className="hint">Generate an engine (or any assembly with component metadata) to inspect it.</p>
      </div>
    );
  }

  return (
    <div className="ai-panel">
      <h3>AI Inspector</h3>
      <p className="metric"><b>Bring-to-life score</b> {report.bringToLifeScore}/100</p>
      <p className="hint">{report.summary}</p>

      <h4>What is still missing</h4>
      {report.missing.length === 0 ? (
        <p className="hint">Nothing critical flagged.</p>
      ) : (
        <ul className="missing-list">
          {report.missing.map((m, i) => (
            <li key={i} className={`prio-${m.priority}`}>
              <b>[{m.priority}]</b> {m.item}
              <br />
              <small>{m.reason}</small>
              <br />
              <small>→ {m.suggestedAction}</small>
            </li>
          ))}
        </ul>
      )}

      <h4>Component explanations</h4>
      <div className="component-list">
        {report.componentExplanations.slice(0, 24).map((c, i) => (
          <div key={i} className="component-row">
            <b>{c.name}</b> <span className="role-tag">{c.role}</span>
            <p>{c.explanation}</p>
          </div>
        ))}
        {report.componentExplanations.length > 24 && (
          <p className="hint">…and {report.componentExplanations.length - 24} more</p>
        )}
      </div>

      <h4>Recommendations</h4>
      <ul>
        {report.recommendations.map((r, i) => (
          <li key={i}>{r}</li>
        ))}
      </ul>
    </div>
  );
}

export function TestingConsolePanel({
  assembly,
  engineFault,
  engineRpm,
  pistonCount = 8,
  engineType = 'V8',
}: Props) {
  const [suite, setSuite] = useState<TestSuite | null>(null);

  const generate = () => {
    const name = assembly?.name || `TITAN ${engineType} Engine`;
    setSuite(createEngineTestSuite(name, engineType));
  };

  const run = () => {
    if (!suite) return;
    const diagnosis = engineDiagnosis(engineFault, engineRpm);
    setSuite(
      runSuite(suite, {
        engineFault,
        rpm: engineRpm,
        diagnosis,
        pistonCount,
      })
    );
  };

  return (
    <div className="ai-panel">
      <h3>AI Testing Console</h3>
      <div className="repair-actions">
        <button onClick={generate}>Generate test suite</button>
        <button onClick={run} disabled={!suite}>
          Run all tests
        </button>
      </div>

      {!suite && <p className="hint">Click “Generate test suite” to let the AI create scenarios for this engine.</p>}

      {suite && (
        <>
          <p className="metric">
            <b>{suite.name}</b>
            {suite.lastRunAt ? ` · last run ${new Date(suite.lastRunAt).toLocaleTimeString()}` : ''}
          </p>
          <ul className="test-list">
            {suite.scenarios.map((s) => (
              <li key={s.id} className={`test-${s.status}`}>
                <b>{s.status.toUpperCase()}</b> {s.name}
                <br />
                <small>{s.description}</small>
                {s.resultMessage && (
                  <>
                    <br />
                    <small>Result: {s.resultMessage}</small>
                  </>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
