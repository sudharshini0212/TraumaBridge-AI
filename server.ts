import 'dotenv/config';
import crypto from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { createServer as createViteServer } from 'vite';
import { SIMULATED_HOSPITALS, SIMULATION_DISCLAIMER } from './src/shared/hospitals.ts';
import { deriveCapabilitiesFromSigns, matchHospitals } from './src/shared/matching.ts';
import { DEMO_SCENARIOS } from './src/shared/scenarios.ts';
import {
  ALLOWED_STATUS_TRANSITIONS,
  INCIDENT_STATUSES,
  type CapabilityCode,
  type IncidentRecord,
  type IncidentStatus,
  type ScenarioEvaluationResult,
} from './src/shared/types.ts';
import {
  createIncident,
  deleteIncident,
  findRecentDuplicate,
  getIncidentById,
  listIncidents,
  resetToDemoSeed,
  StorageError,
  updateIncident,
} from './server/store.ts';
import {
  extractIncidentIntelligence,
  GeminiServiceError,
  isGeminiConfigured,
} from './server/gemini.ts';
import { runDeterministicEvaluationSuite } from './server/evaluator.ts';

const PORT = Number(process.env.PORT) || 3000;
const app = express();

app.use(express.json({ limit: '256kb' }));

// Lightweight zero-dependency sliding-window rate limiter per client IP
function createRateLimiter(options: { windowMs: number; max: number; label: string }) {
  const buckets = new Map<string, number[]>();
  return (req: Request, res: Response, next: NextFunction): void => {
    const forwarded = req.headers['x-forwarded-for'];
    const clientIp =
      typeof forwarded === 'string' && forwarded.trim().length > 0
        ? forwarded.split(',')[0].trim()
        : req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const cutoff = now - options.windowMs;
    const timestamps = (buckets.get(clientIp) ?? []).filter((ts) => ts > cutoff);
    if (timestamps.length >= options.max) {
      const oldest = timestamps[0] ?? now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + options.windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: `Rate limit reached for ${options.label}. Please wait ${retryAfterSec}s before retrying.`,
        code: 'RATE_LIMITED',
      });
      return;
    }
    timestamps.push(now);
    buckets.set(clientIp, timestamps);
    if (buckets.size > 500) {
      for (const [key, list] of buckets.entries()) {
        const active = list.filter((ts) => ts > cutoff);
        if (active.length === 0) buckets.delete(key);
        else buckets.set(key, active);
      }
    }
    next();
  };
}

const aiSubmitLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 20,
  label: 'incident submission and AI extraction',
});
const evaluateLimiter = createRateLimiter({
  windowMs: 60_000,
  max: 6,
  label: 'live AI evaluation runs',
});

// Guard destructive actions (DELETE / reseed). Always requires explicit confirmation header;
// additionally enforces ADMIN_ACCESS_TOKEN when configured in the server environment.
function requireDestructiveGuard(req: Request, res: Response, next: NextFunction): void {
  if (req.headers['x-confirm-destructive'] !== 'true') {
    res.status(400).json({
      error: 'Destructive action requires explicit confirmation header (X-Confirm-Destructive: true).',
      code: 'DESTRUCTIVE_CONFIRMATION_REQUIRED',
    });
    return;
  }
  const configuredToken = process.env.ADMIN_ACCESS_TOKEN?.trim();
  if (configuredToken) {
    const headerToken =
      typeof req.headers['x-admin-token'] === 'string'
        ? req.headers['x-admin-token'].trim()
        : typeof req.headers.authorization === 'string' &&
            req.headers.authorization.startsWith('Bearer ')
          ? req.headers.authorization.slice(7).trim()
          : '';
    const expectedBuf = Buffer.from(configuredToken, 'utf8');
    const providedBuf = Buffer.from(headerToken, 'utf8');
    if (
      expectedBuf.length !== providedBuf.length ||
      !crypto.timingSafeEqual(expectedBuf, providedBuf)
    ) {
      res.status(401).json({
        error: 'Valid admin access token required for destructive operations on this server.',
        code: 'ADMIN_TOKEN_REQUIRED',
      });
      return;
    }
  }
  next();
}

const CoordinatesSchema = z
  .object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  })
  .nullable()
  .optional();

const CreateIncidentSchema = z.object({
  locationText: z
    .string()
    .trim()
    .min(3, 'Incident location must be at least 3 characters.')
    .max(240),
  coordinates: CoordinatesSchema,
  victimCount: z.number().int().min(1, 'At least 1 victim is required.').max(200),
  incidentDateTime: z
    .string()
    .trim()
    .min(1, 'Incident date and time are required.')
    .max(80)
    .refine((value) => Number.isFinite(Date.parse(value)), {
      message: 'Incident date and time must be a valid date/time string.',
    }),
  reportedWarningSigns: z.array(z.string().trim().max(120)).max(20).default([]),
  description: z
    .string()
    .trim()
    .min(
      15,
      'Incident description must be at least 15 characters for structured handover extraction.'
    )
    .max(4000),
  isSimulated: z.boolean().optional().default(false),
  allowManualFallback: z.boolean().optional().default(false),
  allowDuplicate: z.boolean().optional().default(false),
});

const UpdateIncidentSchema = z.object({
  status: z.enum(INCIDENT_STATUSES as [string, ...string[]]).optional(),
  selectedHospitalId: z.string().trim().max(80).nullable().optional(),
  humanVerification: z
    .object({
      verified: z.boolean().optional(),
      verifiedBy: z.string().trim().max(120).optional(),
      notes: z.string().trim().max(1500).optional(),
    })
    .optional(),
});

const EvaluateSchema = z.object({
  scenarioIds: z.array(z.string().trim().max(80)).max(15).optional(),
});

function handleRouteError(err: unknown, res: Response): void {
  if (err instanceof StorageError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  if (err instanceof GeminiServiceError) {
    res.status(err.statusCode).json({ error: err.message, code: err.code });
    return;
  }
  console.error('Unhandled route error:', err instanceof Error ? err.message : 'unknown');
  res.status(500).json({ error: 'An unexpected server error occurred.' });
}

// ---- API Routes ----

app.get('/api/health', (_req: Request, res: Response) => {
  try {
    const incidents = listIncidents();
    res.json({
      status: 'ok',
      geminiConfigured: isGeminiConfigured(),
      storageMode: 'local-file-json',
      incidentCount: incidents.length,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.get('/api/hospitals', (_req: Request, res: Response) => {
  res.json({
    isSimulated: true,
    disclaimer: SIMULATION_DISCLAIMER,
    hospitals: SIMULATED_HOSPITALS,
  });
});

app.get('/api/scenarios', (_req: Request, res: Response) => {
  res.json({
    isSimulated: true,
    scenarios: DEMO_SCENARIOS,
  });
});

app.get('/api/incidents', (_req: Request, res: Response) => {
  try {
    res.json({ incidents: listIncidents() });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.get('/api/incidents/:id', (req: Request, res: Response) => {
  try {
    const record = getIncidentById(String(req.params.id));
    if (!record) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }
    res.json({ incident: record });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.post('/api/incidents', aiSubmitLimiter, async (req: Request, res: Response) => {
  try {
    const parsed = CreateIncidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Validation failed. Please review the incident form fields.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const payload = parsed.data;

    // Duplicate detection within 10-minute active window
    if (!payload.allowDuplicate) {
      const dup = findRecentDuplicate({
        locationText: payload.locationText,
        victimCount: payload.victimCount,
        description: payload.description,
      });
      if (dup) {
        res.status(409).json({
          error: `A matching active incident (${dup.referenceCode}) was already submitted recently. Review the existing record or confirm duplicate submission.`,
          code: 'DUPLICATE_INCIDENT',
          existingIncidentId: dup.id,
          existingReferenceCode: dup.referenceCode,
        });
        return;
      }
    }

    const now = new Date().toISOString();
    const signCapabilities = deriveCapabilitiesFromSigns(payload.reportedWarningSigns);

    let aiExtraction = null;
    let extractionStatus: IncidentRecord['extractionStatus'] = 'manual_pending';
    let extractionError: string | null = null;

    try {
      aiExtraction = await extractIncidentIntelligence({
        locationText: payload.locationText,
        victimCount: payload.victimCount,
        incidentDateTime: payload.incidentDateTime,
        reportedWarningSigns: payload.reportedWarningSigns,
        description: payload.description,
      });
      extractionStatus = 'completed';
    } catch (err) {
      const status = err instanceof GeminiServiceError ? err.statusCode : 502;
      const code = err instanceof GeminiServiceError ? err.code : 'GEMINI_ERROR';
      const message = err instanceof Error ? err.message : 'AI extraction failed.';

      if (!payload.allowManualFallback) {
        res.status(status).json({
          error: message,
          code,
          canSaveManual: true,
        });
        return;
      }

      extractionStatus = 'failed';
      extractionError = message;
    }

    const combinedCaps = new Set<CapabilityCode>(signCapabilities);
    if (aiExtraction) {
      for (const cap of aiExtraction.capabilityCategoriesToVerify) {
        combinedCaps.add(cap);
      }
    }
    const matchingBasisCapabilities = Array.from(combinedCaps);

    const matchResult = matchHospitals({
      hospitals: SIMULATED_HOSPITALS,
      incidentCoordinates: payload.coordinates ?? null,
      victimCount: payload.victimCount,
      requiredCapabilities: matchingBasisCapabilities,
      referenceTimeIso: now,
    });

    const record = await createIncident(({ id, referenceCode }) => ({
      id,
      referenceCode,
      isSimulated: Boolean(payload.isSimulated),
      locationText: payload.locationText,
      coordinates: payload.coordinates ?? null,
      victimCount: payload.victimCount,
      incidentDateTime: payload.incidentDateTime,
      reportedWarningSigns: payload.reportedWarningSigns,
      description: payload.description,
      status: extractionStatus === 'completed' ? 'Awaiting Verification' : 'Reported',
      selectedHospitalId: matchResult.matches[0]?.hospitalId ?? null,
      createdAt: now,
      updatedAt: now,
      extractionStatus,
      extractionError,
      aiExtraction,
      matchedFacilities: matchResult.matches,
      matchingProcessingTimeMs: matchResult.processingTimeMs,
      matchingBasisCapabilities,
      humanVerification: {
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        notes: '',
      },
    }));

    res.status(201).json({ incident: record });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.post('/api/incidents/:id/extract', aiSubmitLimiter, async (req: Request, res: Response) => {
  try {
    const existing = getIncidentById(String(req.params.id));
    if (!existing) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }

    const aiExtraction = await extractIncidentIntelligence({
      locationText: existing.locationText,
      victimCount: existing.victimCount,
      incidentDateTime: existing.incidentDateTime,
      reportedWarningSigns: existing.reportedWarningSigns,
      description: existing.description,
    });

    const combinedCaps = new Set<CapabilityCode>(
      deriveCapabilitiesFromSigns(existing.reportedWarningSigns)
    );
    for (const cap of aiExtraction.capabilityCategoriesToVerify) {
      combinedCaps.add(cap);
    }
    const matchingBasisCapabilities = Array.from(combinedCaps);

    const now = new Date().toISOString();
    const matchResult = matchHospitals({
      hospitals: SIMULATED_HOSPITALS,
      incidentCoordinates: existing.coordinates,
      victimCount: existing.victimCount,
      requiredCapabilities: matchingBasisCapabilities,
      referenceTimeIso: now,
    });

    const updated = await updateIncident(existing.id, (current) => ({
      ...current,
      aiExtraction,
      extractionStatus: 'completed',
      extractionError: null,
      matchedFacilities: matchResult.matches,
      matchingProcessingTimeMs: matchResult.processingTimeMs,
      matchingBasisCapabilities,
      selectedHospitalId:
        current.selectedHospitalId ?? matchResult.matches[0]?.hospitalId ?? null,
      status: current.status === 'Reported' ? 'Awaiting Verification' : current.status,
      updatedAt: now,
    }));

    res.json({ incident: updated });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.patch('/api/incidents/:id', async (req: Request, res: Response) => {
  try {
    const parsed = UpdateIncidentSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        error: 'Invalid update payload.',
        fieldErrors: parsed.error.flatten().fieldErrors,
      });
      return;
    }

    const id = String(req.params.id);
    const existing = getIncidentById(id);
    if (!existing) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }

    if (parsed.data.selectedHospitalId) {
      const validHospital = SIMULATED_HOSPITALS.some(
        (h) => h.id === parsed.data.selectedHospitalId
      );
      if (!validHospital) {
        res
          .status(400)
          .json({ error: 'Selected hospital ID does not exist in simulated dataset.' });
        return;
      }
    }

    // Validate status transition rules
    const nextStatus = (parsed.data.status as IncidentStatus | undefined) ?? existing.status;
    if (nextStatus !== existing.status) {
      const allowed = ALLOWED_STATUS_TRANSITIONS[existing.status] ?? [];
      if (!allowed.includes(nextStatus)) {
        res.status(400).json({
          error: `Invalid status transition from "${existing.status}" to "${nextStatus}". Allowed next states: ${allowed.join(', ')}.`,
          code: 'INVALID_STATUS_TRANSITION',
        });
        return;
      }
    }

    const nextVerified =
      parsed.data.humanVerification?.verified ?? existing.humanVerification.verified;
    const nextVerifiedBy =
      parsed.data.humanVerification?.verifiedBy ?? existing.humanVerification.verifiedBy;

    if (parsed.data.humanVerification?.verified === true && !nextVerifiedBy.trim()) {
      res.status(400).json({
        error: 'Enter the responder name in "Verified by" before marking the incident verified.',
        code: 'VERIFIER_NAME_REQUIRED',
      });
      return;
    }

    if (nextStatus === 'Dispatch Coordinated' && !nextVerified) {
      res.status(400).json({
        error:
          'Human verification must be confirmed before moving an incident to "Dispatch Coordinated".',
        code: 'VERIFICATION_REQUIRED',
      });
      return;
    }

    const updated = await updateIncident(id, (current) => {
      const now = new Date().toISOString();
      const hv = parsed.data.humanVerification
        ? {
            verified:
              parsed.data.humanVerification.verified ?? current.humanVerification.verified,
            verifiedBy:
              parsed.data.humanVerification.verifiedBy ?? current.humanVerification.verifiedBy,
            notes: parsed.data.humanVerification.notes ?? current.humanVerification.notes,
            verifiedAt:
              parsed.data.humanVerification.verified === true
                ? now
                : parsed.data.humanVerification.verified === false
                  ? null
                  : current.humanVerification.verifiedAt,
          }
        : current.humanVerification;

      return {
        ...current,
        status: nextStatus,
        selectedHospitalId:
          parsed.data.selectedHospitalId !== undefined
            ? parsed.data.selectedHospitalId
            : current.selectedHospitalId,
        humanVerification: hv,
        updatedAt: now,
      };
    });

    res.json({ incident: updated });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.delete('/api/incidents/:id', requireDestructiveGuard, async (req: Request, res: Response) => {
  try {
    const deleted = await deleteIncident(String(req.params.id));
    if (!deleted) {
      res.status(404).json({ error: 'Incident record not found.' });
      return;
    }
    res.json({ deleted: true });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.post('/api/incidents/reseed', requireDestructiveGuard, async (_req: Request, res: Response) => {
  try {
    const incidents = await resetToDemoSeed();
    res.json({ incidents });
  } catch (err) {
    handleRouteError(err, res);
  }
});

app.post('/api/evaluate/deterministic', (_req: Request, res: Response) => {
  const results = runDeterministicEvaluationSuite();
  const passedCount = results.filter((r) => r.passed).length;
  res.json({
    isSimulated: true,
    executedAt: new Date().toISOString(),
    summary: {
      total: results.length,
      passed: passedCount,
      failed: results.length - passedCount,
    },
    results,
  });
});

app.post('/api/evaluate', evaluateLimiter, async (req: Request, res: Response) => {
  const parsed = EvaluateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid evaluation request.' });
    return;
  }

  const requestedIds = parsed.data.scenarioIds;
  const targets =
    requestedIds && requestedIds.length > 0
      ? DEMO_SCENARIOS.filter((s) => requestedIds.includes(s.id))
      : DEMO_SCENARIOS;

  if (targets.length === 0) {
    res.status(400).json({ error: 'No matching predefined scenarios found.' });
    return;
  }

  const evaluateOne = async (
    scenario: (typeof DEMO_SCENARIOS)[number]
  ): Promise<ScenarioEvaluationResult> => {
    const scenarioStart = Date.now();
    try {
      const extraction = await extractIncidentIntelligence({
        locationText: scenario.locationText,
        victimCount: scenario.victimCount,
        incidentDateTime: new Date().toISOString(),
        reportedWarningSigns: scenario.reportedWarningSigns,
        description: scenario.description,
      });

      const caps = Array.from(
        new Set<CapabilityCode>([
          ...deriveCapabilitiesFromSigns(scenario.reportedWarningSigns),
          ...extraction.capabilityCategoriesToVerify,
        ])
      );

      const matchResult = matchHospitals({
        hospitals: SIMULATED_HOSPITALS,
        incidentCoordinates: scenario.coordinates,
        victimCount: scenario.victimCount,
        requiredCapabilities: caps,
      });

      const top = matchResult.matches[0] ?? null;

      const fieldsPresent: string[] = [];
      const fieldsMissing: string[] = [];
      const checkField = (label: string, present: boolean) => {
        if (present) fieldsPresent.push(label);
        else fieldsMissing.push(label);
      };

      checkField('Summary Headline', extraction.summaryTitle.length > 5);
      checkField('Handover Summary', extraction.handoverSummary.length > 25);
      checkField('Reported Facts List', extraction.reportedFacts.length >= 2);
      checkField('Victim Count Captured', extraction.victimCountExtracted !== null);
      checkField('Incident Category', extraction.incidentType.length > 3);
      checkField('Missing Info Flagged', extraction.missingInformation.length >= 1);
      checkField('Unknown Details Distinguished', extraction.unknownInformation.length >= 1);
      checkField(
        'Capability Categories Flagged',
        extraction.capabilityCategoriesToVerify.length >= 1
      );

      const scorePercent = Math.round(
        (fieldsPresent.length / (fieldsPresent.length + fieldsMissing.length)) * 100
      );

      const combinedMissingText = [
        ...extraction.missingInformation,
        ...extraction.unknownInformation,
      ]
        .join(' ')
        .toLowerCase();

      const matchedConcepts: string[] = [];
      const missedConcepts: string[] = [];
      for (const concept of scenario.expectedMissingConcepts) {
        const escaped = concept.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        if (new RegExp(`\\b${escaped}\\b`, 'i').test(combinedMissingText)) {
          matchedConcepts.push(concept);
        } else {
          missedConcepts.push(concept);
        }
      }

      const matchedExpected = top
        ? scenario.expectedPrimaryCapabilities.filter((cap) =>
            top.matchedCapabilities.includes(cap)
          )
        : [];
      const alignmentPercent = top
        ? Math.round(
            (matchedExpected.length / scenario.expectedPrimaryCapabilities.length) * 100
          )
        : 0;

      return {
        scenarioId: scenario.id,
        title: scenario.title,
        isSimulated: true,
        status: 'success',
        processingTime: {
          extractionMs: extraction.processingTimeMs,
          matchingMs: matchResult.processingTimeMs,
          totalMs: Date.now() - scenarioStart,
        },
        completeness: {
          fieldsPresent,
          fieldsMissing,
          scorePercent,
        },
        missingInfoCheck: {
          expectedMissingConcepts: scenario.expectedMissingConcepts,
          detectedMissingItems: [
            ...extraction.missingInformation,
            ...extraction.unknownInformation,
          ].slice(0, 8),
          matchedConcepts,
          missedConcepts,
          conceptsFlaggedCount: matchedConcepts.length,
          conceptsTotalCount: scenario.expectedMissingConcepts.length,
        },
        facilityMatching: {
          topFacilityId: top?.hospitalId ?? null,
          topFacilityName: top?.hospitalName ?? null,
          topFacilityScore: top?.totalScore ?? null,
          topFacilityDistanceKm: top?.estimatedRoadKm ?? null,
          requiredCapabilitiesMatched: matchedExpected.length,
          requiredCapabilitiesTotal: scenario.expectedPrimaryCapabilities.length,
          alignmentPercent,
          expectedCapabilities: scenario.expectedPrimaryCapabilities,
          matchedCapabilities: matchedExpected,
        },
        aiExtraction: extraction,
        topThreeMatches: matchResult.matches.slice(0, 3),
        testedAt: new Date().toISOString(),
      };
    } catch (err) {
      return {
        scenarioId: scenario.id,
        title: scenario.title,
        isSimulated: true,
        status: 'error',
        errorMessage: err instanceof Error ? err.message : 'Evaluation run failed.',
        processingTime: {
          extractionMs: 0,
          matchingMs: 0,
          totalMs: Date.now() - scenarioStart,
        },
        completeness: { fieldsPresent: [], fieldsMissing: [], scorePercent: 0 },
        missingInfoCheck: {
          expectedMissingConcepts: scenario.expectedMissingConcepts,
          detectedMissingItems: [],
          matchedConcepts: [],
          missedConcepts: [...scenario.expectedMissingConcepts],
          conceptsFlaggedCount: 0,
          conceptsTotalCount: scenario.expectedMissingConcepts.length,
        },
        facilityMatching: {
          topFacilityId: null,
          topFacilityName: null,
          topFacilityScore: null,
          topFacilityDistanceKm: null,
          requiredCapabilitiesMatched: 0,
          requiredCapabilitiesTotal: scenario.expectedPrimaryCapabilities.length,
          alignmentPercent: 0,
          expectedCapabilities: scenario.expectedPrimaryCapabilities,
          matchedCapabilities: [],
        },
        aiExtraction: null,
        topThreeMatches: [],
        testedAt: new Date().toISOString(),
      };
    }
  };

  // Run independent scenarios concurrently via Promise.allSettled in batches of 3
  const results: ScenarioEvaluationResult[] = [];
  for (let i = 0; i < targets.length; i += 3) {
    const batch = targets.slice(i, i + 3);
    const settled = await Promise.allSettled(batch.map(evaluateOne));
    settled.forEach((entry, idx) => {
      if (entry.status === 'fulfilled') {
        results.push(entry.value);
      } else {
        const scenario = batch[idx];
        results.push({
          scenarioId: scenario.id,
          title: scenario.title,
          isSimulated: true,
          status: 'error',
          errorMessage:
            entry.reason instanceof Error ? entry.reason.message : 'Scenario execution rejected.',
          processingTime: { extractionMs: 0, matchingMs: 0, totalMs: 0 },
          completeness: { fieldsPresent: [], fieldsMissing: [], scorePercent: 0 },
          missingInfoCheck: {
            expectedMissingConcepts: scenario.expectedMissingConcepts,
            detectedMissingItems: [],
            matchedConcepts: [],
            missedConcepts: [...scenario.expectedMissingConcepts],
            conceptsFlaggedCount: 0,
            conceptsTotalCount: scenario.expectedMissingConcepts.length,
          },
          facilityMatching: {
            topFacilityId: null,
            topFacilityName: null,
            topFacilityScore: null,
            topFacilityDistanceKm: null,
            requiredCapabilitiesMatched: 0,
            requiredCapabilitiesTotal: scenario.expectedPrimaryCapabilities.length,
            alignmentPercent: 0,
            expectedCapabilities: scenario.expectedPrimaryCapabilities,
            matchedCapabilities: [],
          },
          aiExtraction: null,
          topThreeMatches: [],
          testedAt: new Date().toISOString(),
        });
      }
    });
  }

  res.json({
    isSimulated: true,
    disclaimer:
      'All scenarios, hospital capacities, and test metrics reflect simulated evaluation inputs processed by the live extraction and matching pipeline.',
    executedAt: new Date().toISOString(),
    results,
  });
});

// Unknown API route handler
app.use('/api', (_req: Request, res: Response) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

// Error boundary for malformed JSON or unexpected errors (never expose stack traces or file paths)
app.use(
  (
    err: Error & { status?: number; type?: string },
    _req: Request,
    res: Response,
    _next: NextFunction
  ) => {
    if (err instanceof SyntaxError && (err.status === 400 || err.type === 'entity.parse.failed')) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    if (err instanceof StorageError) {
      res.status(err.statusCode).json({ error: err.message, code: err.code });
      return;
    }
    console.error('Server error:', err.message);
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  }
);

async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`TraumaBridge AI server running at http://localhost:${PORT}`);
    console.log(`Gemini API configured: ${isGeminiConfigured()}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err instanceof Error ? err.message : 'unknown');
  process.exit(1);
});
