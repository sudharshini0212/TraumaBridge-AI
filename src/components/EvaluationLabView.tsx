import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Loader2, Play, XCircle } from 'lucide-react';
import {
  CAPABILITY_LABELS,
  type DemoScenario,
  type DeterministicTestResult,
  type ScenarioEvaluationResult,
} from '../shared/types.ts';
import { runDeterministicEvaluation, runScenarioEvaluation } from '../lib/api.ts';

interface EvaluationLabViewProps {
  scenarios: DemoScenario[];
  geminiConfigured: boolean | null;
}

export function EvaluationLabView({ scenarios, geminiConfigured }: EvaluationLabViewProps) {
  const [runningLive, setRunningLive] = useState(false);
  const [runningDet, setRunningDet] = useState(false);
  const [runningScenarioId, setRunningScenarioId] = useState<string | null>(null);
  const [results, setResults] = useState<ScenarioEvaluationResult[]>([]);
  const [detResults, setDetResults] = useState<DeterministicTestResult[]>([]);
  const [executedAt, setExecutedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRunDeterministic() {
    setRunningDet(true);
    setError(null);
    try {
      const data = await runDeterministicEvaluation();
      setDetResults(data.results);
      setExecutedAt(data.executedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deterministic evaluation failed.');
    } finally {
      setRunningDet(false);
    }
  }

  async function handleRunLive(scenarioIds?: string[]) {
    setRunningLive(true);
    setRunningScenarioId(scenarioIds?.length === 1 ? scenarioIds[0] : 'ALL');
    setError(null);
    try {
      const data = await runScenarioEvaluation(scenarioIds);
      if (scenarioIds?.length === 1) {
        setResults((prev) => {
          const rest = prev.filter((r) => r.scenarioId !== scenarioIds[0]);
          return [...rest, ...data.results];
        });
      } else {
        setResults(data.results);
      }
      setExecutedAt(data.executedAt);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Evaluation run failed.');
    } finally {
      setRunningLive(false);
      setRunningScenarioId(null);
    }
  }

  async function handleRunAll() {
    await handleRunDeterministic();
    await handleRunLive();
  }

  function exportJsonReport() {
    const payload = {
      platform: 'TraumaBridge AI',
      event: 'IIT Madras Road Safety Innovation Challenge & Hackathon 2027',
      isSimulated: true,
      executedAt,
      deterministicSuite: detResults,
      liveScenarioSuite: results,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `traumabridge-simulated-evaluation-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const detPassed = detResults.filter((d) => d.passed).length;
  const livePassed = results.filter((r) => r.status === 'success').length;
  const totalRun = detResults.length + results.length;
  const totalPassed = detPassed + livePassed;

  const successful = results.filter((r) => r.status === 'success');
  const avgCompleteness =
    successful.length > 0
      ? Math.round(
          successful.reduce((acc, r) => acc + r.completeness.scorePercent, 0) / successful.length
        )
      : null;
  const avgAlignment =
    successful.length > 0
      ? Math.round(
          successful.reduce((acc, r) => acc + r.facilityMatching.alignmentPercent, 0) /
            successful.length
        )
      : null;
  const avgExtractionMs =
    successful.length > 0
      ? Math.round(
          successful.reduce((acc, r) => acc + r.processingTime.extractionMs, 0) /
            successful.length
        )
      : null;
  const avgMatchingMs =
    successful.length > 0
      ? Math.round(
          (successful.reduce((acc, r) => acc + r.processingTime.matchingMs, 0) /
            successful.length) *
            10
        ) / 10
      : null;

  const busy = runningLive || runningDet;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
            Demonstration &amp; Evaluation Lab
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-3xl">
            Reproducible 14-case <strong className="font-medium text-[#0F1E36]">simulated</strong>{' '}
            evaluation suite: 8 deterministic verification checks (matching weights, stale/unavailable
            capacity, tie-breaking, no suitable facility, invalid AI outputs, status rules) plus 6
            live Gemini crash scenarios. All hospital data and test results are simulated.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {totalRun > 0 && (
            <button
              type="button"
              onClick={exportJsonReport}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Export JSON
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunDeterministic()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {runningDet ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running Checks...
              </>
            ) : (
              'Run 8 Deterministic Checks'
            )}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunAll()}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {busy && runningScenarioId === 'ALL' ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running Full Suite...
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5" />
                Run Full 14-Case Suite
              </>
            )}
          </button>
        </div>
      </div>

      {geminiConfigured === false && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-md bg-amber-50 border border-amber-200 text-xs text-amber-950"
        >
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p>
            Gemini API key is not configured on the server. Deterministic checks still run offline;
            add <code className="font-mono">GEMINI_API_KEY</code> in Settings &gt; Secrets to run
            the 6 live AI crash scenarios.
          </p>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 p-4 rounded-md bg-red-50 border border-red-200 text-xs text-red-950"
        >
          <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {/* Summary Metrics Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-md divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Test Suite Pass Rate</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F1E36]">
            {totalRun > 0 ? `${totalPassed}/${totalRun}` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {totalRun > 0 ? 'Simulated checks passed' : 'Click Run to measure'}
          </div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Information Completeness (Live AI Avg)
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F1E36]">
            {avgCompleteness !== null ? `${avgCompleteness}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Core handover fields populated</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">
            Facility Alignment (Live AI Avg)
          </div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#1E3A5F]">
            {avgAlignment !== null ? `${avgAlignment}%` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">Top match vs expected categories</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Avg. Latency (AI / Matching)</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F1E36]">
            {avgExtractionMs !== null ? `${avgExtractionMs} ms` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums">
            {avgMatchingMs !== null
              ? `Matching avg: ${avgMatchingMs} ms`
              : 'Separated AI vs matching timing'}
          </div>
        </div>
      </div>

      {/* Deterministic Suite Results */}
      {detResults.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F1E36]">
              Deterministic Algorithm &amp; Validation Checks ({detPassed}/{detResults.length} Passed)
            </h2>
            <span className="text-xs font-mono text-slate-500">
              SIMULATED TEST FIXTURES · NO EXTERNAL API CALLS
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  <th className="py-2.5 px-4">Test Case / Criteria</th>
                  <th className="py-2.5 px-4">Outcome</th>
                  <th className="py-2.5 px-4 text-right whitespace-nowrap">Time</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {detResults.map((d) => (
                  <tr key={d.id} className="bg-white">
                    <td className="py-3 px-4 align-top whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                          d.passed ? 'text-emerald-800' : 'text-[#991B1B]'
                        }`}
                      >
                        {d.passed ? (
                          <CheckCircle2 className="w-4 h-4 shrink-0" />
                        ) : (
                          <XCircle className="w-4 h-4 shrink-0" />
                        )}
                        {d.passed ? 'PASS' : 'FAIL'}
                      </span>
                    </td>
                    <td className="py-3 px-4 align-top">
                      <div className="font-medium text-[#0F1E36]">{d.title}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{d.details}</div>
                    </td>
                    <td className="py-3 px-4 align-top text-xs text-slate-700 leading-relaxed max-w-md">
                      {d.summary}
                    </td>
                    <td className="py-3 px-4 align-top text-right font-mono tabular-nums text-xs text-slate-600 whitespace-nowrap">
                      {d.processingTimeMs} ms
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Live AI Simulated Scenarios Catalog */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F1E36]">
            Live AI Crash Scenarios ({scenarios.length} Simulated Cases)
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleRunLive()}
            className="text-xs font-medium text-[#1E3A5F] hover:underline disabled:opacity-50"
          >
            Run all {scenarios.length} live AI scenarios
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {scenarios.map((sc, idx) => {
            const res = results.find((r) => r.scenarioId === sc.id);
            const isThisRunning =
              runningLive && (runningScenarioId === sc.id || runningScenarioId === 'ALL');
            return (
              <div
                key={sc.id}
                className="bg-white border border-slate-200 rounded-md p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="text-xs font-mono text-slate-500">
                    Scenario {String(idx + 1).padStart(2, '0')} · Simulated Input
                  </div>
                  <h3 className="text-base font-semibold text-[#0F1E36] leading-snug">
                    {sc.title}
                  </h3>
                  <p className="text-xs text-slate-600 leading-relaxed">{sc.subtitle}</p>
                  <p className="text-xs text-slate-500 leading-relaxed pt-1">{sc.expectedNotes}</p>
                  <div className="text-[11px] text-slate-600 pt-1">
                    <span className="font-semibold text-[#0F1E36]">Expected capabilities: </span>
                    {sc.expectedPrimaryCapabilities.map((c) => CAPABILITY_LABELS[c]).join(', ')}
                  </div>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-slate-500">
                    {res
                      ? res.status === 'success'
                        ? `PASS · ${res.processingTime.totalMs} ms`
                        : 'FAIL · Error'
                      : 'Not yet run'}
                  </span>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleRunLive([sc.id])}
                    className="px-3 py-1.5 text-xs font-medium text-[#0F1E36] bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
                  >
                    {isThisRunning ? 'Running...' : 'Run Scenario'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Live Results Detail Table */}
      {results.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-[#0F1E36]">
              Live AI Scenario Results ({livePassed}/{results.length} Passed)
            </h2>
            <span className="text-xs font-mono text-slate-500">
              All outputs labeled SIMULATED · Live API timings measured
            </span>
          </div>

          <div className="divide-y divide-slate-200">
            {results.map((r) => (
              <div key={r.scenarioId} className="p-5 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3">
                  <div>
                    <div
                      className={`text-xs font-mono font-semibold ${
                        r.status === 'success' ? 'text-emerald-800' : 'text-[#991B1B]'
                      }`}
                    >
                      {r.status === 'success' ? 'PASS' : 'FAIL'} · SIMULATED SCENARIO
                    </div>
                    <h3 className="text-base font-semibold text-[#0F1E36] mt-0.5">{r.title}</h3>
                  </div>

                  {r.status === 'success' && (
                    <div className="flex flex-wrap gap-6 text-xs font-mono tabular-nums">
                      <div>
                        <span className="text-slate-500 block">Completeness</span>
                        <span className="text-sm font-semibold text-[#0F1E36]">
                          {r.completeness.scorePercent}% ({r.completeness.fieldsPresent.length}/8)
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Missing-Info Concepts</span>
                        <span className="text-sm font-semibold text-[#0F1E36]">
                          {r.missingInfoCheck.conceptsFlaggedCount}/
                          {r.missingInfoCheck.conceptsTotalCount}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Facility Alignment</span>
                        <span className="text-sm font-semibold text-[#1E3A5F]">
                          {r.facilityMatching.alignmentPercent}%
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Time (AI / Match / Total)</span>
                        <span className="text-sm font-semibold text-[#0F1E36]">
                          {r.processingTime.extractionMs} / {r.processingTime.matchingMs} /{' '}
                          {r.processingTime.totalMs} ms
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {r.status === 'error' ? (
                  <div className="p-3 rounded bg-red-50 border border-red-200 text-xs text-red-950">
                    {r.errorMessage}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                    <div className="p-3.5 rounded-md bg-[#F6F8FB] border border-slate-200 space-y-2.5">
                      <div className="font-semibold text-[#0F1E36]">AI Handover Summary Output</div>
                      <p className="text-slate-700 leading-relaxed">
                        {r.aiExtraction?.handoverSummary}
                      </p>
                      <div className="pt-1.5 border-t border-slate-200 space-y-1.5">
                        <div>
                          <span className="font-semibold text-emerald-800">
                            Matched expected missing-info concepts ({r.missingInfoCheck.matchedConcepts.length}):{' '}
                          </span>
                          <span className="font-mono text-[11px] text-slate-700">
                            {r.missingInfoCheck.matchedConcepts.length > 0
                              ? r.missingInfoCheck.matchedConcepts.join(', ')
                              : 'None'}
                          </span>
                        </div>
                        <div>
                          <span className="font-semibold text-[#991B1B]">
                            Missed expected missing-info concepts ({r.missingInfoCheck.missedConcepts.length}):{' '}
                          </span>
                          <span className="font-mono text-[11px] text-slate-700">
                            {r.missingInfoCheck.missedConcepts.length > 0
                              ? r.missingInfoCheck.missedConcepts.join(', ')
                              : 'None'}
                          </span>
                        </div>
                      </div>
                      <div className="pt-1 text-slate-600">
                        <span className="font-medium text-[#0F1E36]">Sample flagged gaps: </span>
                        {r.missingInfoCheck.detectedMissingItems.slice(0, 3).join(' · ') || 'None'}
                      </div>
                    </div>

                    <div className="p-3.5 rounded-md bg-[#F6F8FB] border border-slate-200 space-y-2.5">
                      <div className="font-semibold text-[#0F1E36]">
                        Top 3 Ranked Simulated Facilities
                      </div>
                      <div className="space-y-2.5">
                        {r.topThreeMatches.map((m, idx) => (
                          <div
                            key={m.hospitalId}
                            className="p-2.5 bg-white border border-slate-200 rounded space-y-1"
                          >
                            <div className="flex flex-wrap items-baseline justify-between gap-2">
                              <span className="font-semibold text-[#0F1E36]">
                                #{idx + 1} {m.hospitalCode} — {m.hospitalName}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-slate-600">
                                {m.totalScore.toFixed(1)}/100 · ~{m.estimatedRoadKm} km · {m.confidence}
                              </span>
                            </div>
                            <ul className="space-y-0.5 text-[11px] text-slate-600">
                              {m.reasons.slice(0, 2).map((reason, rIdx) => (
                                <li key={rIdx}>• {reason}</li>
                              ))}
                            </ul>
                            <div className="text-[11px] text-slate-600">
                              <span className="font-medium text-[#991B1B]">Missing capabilities: </span>
                              {m.missingCapabilities.length > 0
                                ? m.missingCapabilities.map((c) => CAPABILITY_LABELS[c]).join(', ')
                                : 'None'}
                            </div>
                          </div>
                        ))}
                      </div>
                      <p className="text-slate-600 pt-1">
                        Expected capabilities matched at #1:{' '}
                        {r.facilityMatching.matchedCapabilities
                          .map((c) => CAPABILITY_LABELS[c])
                          .join(', ') || 'None'}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
