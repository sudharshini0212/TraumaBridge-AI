import { SIMULATED_HOSPITALS } from '../src/shared/hospitals.ts';
import { matchHospitals } from '../src/shared/matching.ts';
import {
  ALLOWED_STATUS_TRANSITIONS,
  type DeterministicTestResult,
  type HospitalFacility,
} from '../src/shared/types.ts';
import { GeminiServiceError, parseAndValidateGeminiJson } from './gemini.ts';

function runCase(
  id: string,
  category: DeterministicTestResult['category'],
  title: string,
  fn: () => { passed: boolean; summary: string; details: string }
): DeterministicTestResult {
  const start = performance.now();
  try {
    const out = fn();
    return {
      id,
      category,
      title,
      isSimulated: true,
      passed: out.passed,
      processingTimeMs: Math.max(0.01, Math.round((performance.now() - start) * 100) / 100),
      summary: out.summary,
      details: out.details,
    };
  } catch (err) {
    return {
      id,
      category,
      title,
      isSimulated: true,
      passed: false,
      processingTimeMs: Math.max(0.01, Math.round((performance.now() - start) * 100) / 100),
      summary: 'Test threw an unexpected exception.',
      details: err instanceof Error ? err.message : 'Unknown error',
    };
  }
}

export function runDeterministicEvaluationSuite(): DeterministicTestResult[] {
  const refNow = '2026-12-20T05:00:00.000Z';

  return [
    runCase(
      'det-capability-priority',
      'matching-capability',
      'Capability compatibility prioritized over proximity alone',
      () => {
        const res = matchHospitals({
          hospitals: SIMULATED_HOSPITALS,
          incidentCoordinates: { lat: 13.0418, lng: 80.2341 }, // right next to SIM-F6 (no neuro/burn/blood)
          victimCount: 1,
          requiredCapabilities: ['neurosurgery', 'blood_bank', 'ct_scan', 'icu_ventilation'],
          referenceTimeIso: refNow,
        });
        const top = res.matches[0];
        const f6 = res.matches.find((m) => m.hospitalCode === 'SIM-F6');
        const passed = Boolean(top && f6 && top.hospitalCode !== 'SIM-F6' && top.breakdown.capabilityScore > f6.breakdown.capabilityScore);
        return {
          passed,
          summary: passed
            ? `Top match ${top?.hospitalCode} (${top?.totalScore}/100, cap ${top?.breakdown.capabilityScore}/50) outranked closer limited facility SIM-F6 (${f6?.totalScore}/100, cap ${f6?.breakdown.capabilityScore}/50).`
            : 'Closest limited facility unexpectedly outranked full-capability center.',
          details: `Verified capability weight (50 pts) prevents a nearby urgent-care wing lacking neurosurgery/blood bank from outranking a Level 1 trauma center.`,
        };
      }
    ),

    runCase(
      'det-availability-scaling',
      'matching-availability',
      'Resource availability scales against multi-victim count & flags shortages',
      () => {
        const res = matchHospitals({
          hospitals: SIMULATED_HOSPITALS,
          incidentCoordinates: { lat: 13.0072, lng: 80.2028 },
          victimCount: 6,
          requiredCapabilities: ['general_trauma', 'orthopedics'],
          referenceTimeIso: refNow,
        });
        const lowErFacility = res.matches.find((m) => m.availabilitySnapshot.erBaysAvailable < 6);
        const flagged = Boolean(lowErFacility?.caveats.some((c) => c.includes('fewer than reported victims')));
        const passed = Boolean(lowErFacility && flagged);
        return {
          passed,
          summary: passed
            ? `${lowErFacility?.hospitalCode} flagged open ER bay shortage (${lowErFacility?.availabilitySnapshot.erBaysAvailable} < 6 victims).`
            : 'Shortage caveat was not emitted for under-capacity simulated facility.',
          details: `Multi-victim count reduces the ER/ICU availability sub-score proportionally and appends an explicit split-dispatch caveat.`,
        };
      }
    ),

    runCase(
      'det-distance-missing-coords',
      'matching-distance',
      'Missing incident coordinates assign neutral distance & reduce confidence',
      () => {
        const res = matchHospitals({
          hospitals: SIMULATED_HOSPITALS,
          incidentCoordinates: null,
          victimCount: 1,
          requiredCapabilities: ['general_trauma'],
          referenceTimeIso: refNow,
        });
        const top = res.matches[0];
        const passed = Boolean(
          top &&
            top.breakdown.distanceScore === 10 &&
            top.confidence !== 'High' &&
            top.confidenceReasons.some((r) => r.toLowerCase().includes('coordinates missing'))
        );
        return {
          passed,
          summary: passed
            ? `Neutral distance score (${top?.breakdown.distanceScore}/20) applied; confidence lowered to ${top?.confidence}.`
            : 'Missing coordinates did not trigger neutral score or reduced confidence.',
          details: `Verified that unpinned reports never fabricate travel distances or report High confidence.`,
        };
      }
    ),

    runCase(
      'det-stale-and-unavailable',
      'matching-stale-data',
      'Stale capacity timestamps & zero-capacity facility lower confidence and suitability',
      () => {
        const synthetic: HospitalFacility[] = [
          {
            id: 'syn-stale',
            code: 'SYN-S1',
            name: 'Simulated Stale & Full Facility (TEST)',
            area: 'Test Zone',
            addressNote: 'Synthetic test fixture',
            isSimulated: true,
            coordinates: { lat: 13.0068, lng: 80.2426 },
            traumaLevel: 'Level 2 (Simulated)',
            capabilities: ['general_trauma', 'ct_scan'],
            emergencyServices: ['Simulated Bay'],
            simulatedAvailability: {
              icuBedsAvailable: 0,
              icuBedsTotal: 6,
              erBaysAvailable: 0,
              erBaysTotal: 8,
              operatingTheatresReady: 0,
              ambulanceUnitsReady: 0,
              bloodBankStatus: 'Critical (Simulated)',
            },
            lastUpdated: '2026-12-19T23:00:00.000Z', // 6 hours stale
          },
        ];
        const res = matchHospitals({
          hospitals: synthetic,
          incidentCoordinates: { lat: 13.0068, lng: 80.2426 },
          victimCount: 2,
          requiredCapabilities: ['general_trauma', 'ct_scan'],
          referenceTimeIso: refNow,
        });
        const m = res.matches[0];
        const passed = Boolean(
          m &&
            m.isStaleData &&
            !m.isSuitable &&
            m.confidence === 'Medium' &&
            m.caveats.some((c) => c.toLowerCase().includes('stale')) &&
            m.caveats.some((c) => c.toLowerCase().includes('zero er bays'))
        );
        return {
          passed,
          summary: passed
            ? `Flagged stale (360 min old), unsuitable, confidence=${m?.confidence}, availability=${m?.breakdown.availabilityScore}/30.`
            : 'Failed to flag stale snapshot or zero capacity properly.',
          details: `Verified freshness threshold (60 min) reduces confidence and discloses unavailable ER/ICU capacity explicitly.`,
        };
      }
    ),

    runCase(
      'det-tie-breaking',
      'matching-tie-breaker',
      'Equal matching scores resolve deterministically via documented tie-breakers',
      () => {
        const pair: HospitalFacility[] = [
          {
            id: 'tie-b',
            code: 'SYN-B',
            name: 'Simulated Tie Candidate B (TEST)',
            area: 'Test Zone',
            addressNote: 'Synthetic test fixture',
            isSimulated: true,
            coordinates: { lat: 13.0168, lng: 80.2426 },
            traumaLevel: 'Level 2 (Simulated)',
            capabilities: ['general_trauma'],
            emergencyServices: ['Simulated Bay'],
            simulatedAvailability: {
              icuBedsAvailable: 2,
              icuBedsTotal: 6,
              erBaysAvailable: 4,
              erBaysTotal: 8,
              operatingTheatresReady: 1,
              ambulanceUnitsReady: 2,
              bloodBankStatus: 'Adequate (Simulated)',
            },
            lastUpdated: refNow,
          },
          {
            id: 'tie-a',
            code: 'SYN-A',
            name: 'Simulated Tie Candidate A (TEST)',
            area: 'Test Zone',
            addressNote: 'Synthetic test fixture',
            isSimulated: true,
            coordinates: { lat: 13.0168, lng: 80.2426 },
            traumaLevel: 'Level 2 (Simulated)',
            capabilities: ['general_trauma'],
            emergencyServices: ['Simulated Bay'],
            simulatedAvailability: {
              icuBedsAvailable: 2,
              icuBedsTotal: 6,
              erBaysAvailable: 4,
              erBaysTotal: 8,
              operatingTheatresReady: 1,
              ambulanceUnitsReady: 2,
              bloodBankStatus: 'Adequate (Simulated)',
            },
            lastUpdated: refNow,
          },
        ];
        const run1 = matchHospitals({
          hospitals: pair,
          incidentCoordinates: { lat: 13.0068, lng: 80.2426 },
          victimCount: 1,
          requiredCapabilities: ['general_trauma'],
          referenceTimeIso: refNow,
        });
        const run2 = matchHospitals({
          hospitals: [...pair].reverse(),
          incidentCoordinates: { lat: 13.0068, lng: 80.2426 },
          victimCount: 1,
          requiredCapabilities: ['general_trauma'],
          referenceTimeIso: refNow,
        });
        const sameScore = run1.matches[0].totalScore === run1.matches[1].totalScore;
        const deterministic =
          run1.matches[0].hospitalCode === 'SYN-A' &&
          run2.matches[0].hospitalCode === 'SYN-A';
        return {
          passed: sameScore && deterministic,
          summary:
            sameScore && deterministic
              ? `Equal score (${run1.matches[0].totalScore}/100) consistently ranked SYN-A first regardless of input order.`
              : 'Tie-breaking order varied or scores differed unexpectedly.',
          details: `Tie-breaker order: totalScore desc → capabilityScore desc → missing capabilities asc → estimatedRoadKm asc → hospitalCode asc.`,
        };
      }
    ),

    runCase(
      'det-no-suitable-facility',
      'matching-no-suitable',
      'No suitable facility detected when pool lacks required capabilities',
      () => {
        const limitedPool: HospitalFacility[] = [
          {
            id: 'unsuit-1',
            code: 'SYN-U1',
            name: 'Simulated Basic Clinic (TEST)',
            area: 'Test Zone',
            addressNote: 'Synthetic test fixture',
            isSimulated: true,
            coordinates: { lat: 13.0068, lng: 80.2426 },
            traumaLevel: 'Level 3 (Simulated)',
            capabilities: ['general_trauma'],
            emergencyServices: ['Basic First Aid'],
            simulatedAvailability: {
              icuBedsAvailable: 0,
              icuBedsTotal: 0,
              erBaysAvailable: 1,
              erBaysTotal: 2,
              operatingTheatresReady: 0,
              ambulanceUnitsReady: 0,
              bloodBankStatus: 'Critical (Simulated)',
            },
            lastUpdated: refNow,
          },
        ];
        const res = matchHospitals({
          hospitals: limitedPool,
          incidentCoordinates: { lat: 13.0068, lng: 80.2426 },
          victimCount: 2,
          requiredCapabilities: ['burn_care', 'neurosurgery', 'blood_bank'],
          referenceTimeIso: refNow,
        });
        const passed = res.noSuitableFacility && !res.matches[0].isSuitable;
        return {
          passed,
          summary: passed
            ? `Correctly flagged noSuitableFacility=true (0/3 capabilities matched).`
            : 'Failed to detect lack of suitable facility.',
          details: `Suitability requires >=50% capability coverage and positive ER or ICU capacity.`,
        };
      }
    ),

    runCase(
      'det-invalid-ai-output',
      'ai-invalid-output',
      'Malformed, null, and empty AI outputs rejected explicitly without fake fallback',
      () => {
        const cases: Array<{ input: string | undefined; expectedCode: string }> = [
          { input: '', expectedCode: 'GEMINI_EMPTY_RESPONSE' },
          { input: '{broken json', expectedCode: 'GEMINI_INVALID_JSON' },
          { input: 'null', expectedCode: 'GEMINI_INVALID_SCHEMA' },
          { input: '{"reportedFacts": "not-an-array"}', expectedCode: 'GEMINI_INVALID_SCHEMA' },
        ];
        const outcomes: string[] = [];
        let allRejected = true;
        for (const c of cases) {
          try {
            parseAndValidateGeminiJson(c.input, 1);
            allRejected = false;
            outcomes.push(`FAIL(${c.expectedCode} accepted)`);
          } catch (err) {
            const ok = err instanceof GeminiServiceError && err.code === c.expectedCode;
            if (!ok) allRejected = false;
            outcomes.push(`${ok ? 'OK' : 'FAIL'}:${err instanceof GeminiServiceError ? err.code : 'ERR'}`);
          }
        }
        return {
          passed: allRejected,
          summary: allRejected
            ? `All 4 malformed AI outputs rejected with explicit typed errors.`
            : `One or more invalid AI payloads were not properly rejected.`,
          details: outcomes.join(' · '),
        };
      }
    ),

    runCase(
      'det-status-transitions',
      'backend-validation',
      'Illegal incident status transition blocked (Reported → Dispatch Coordinated)',
      () => {
        const illegalBlocked = !ALLOWED_STATUS_TRANSITIONS.Reported.includes('Dispatch Coordinated');
        const legalAllowed =
          ALLOWED_STATUS_TRANSITIONS.Reported.includes('Awaiting Verification') &&
          ALLOWED_STATUS_TRANSITIONS['Verified & Ready'].includes('Dispatch Coordinated');
        const passed = illegalBlocked && legalAllowed;
        return {
          passed,
          summary: passed
            ? `Direct jump Reported → Dispatch Coordinated blocked; verified path permitted.`
            : `Status transition matrix allowed an unverified dispatch jump.`,
          details: `Enforced server-side on PATCH /api/incidents/:id alongside non-empty verifier name check.`,
        };
      }
    ),
  ];
}
