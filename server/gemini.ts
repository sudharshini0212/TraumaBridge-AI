import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import {
  ALL_CAPABILITY_CODES,
  type AIExtractionResult,
  type CapabilityCode,
  type PriorityIndicator,
} from '../src/shared/types.ts';

export class GeminiServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(message: string, statusCode = 502, code = 'GEMINI_API_ERROR') {
    super(message);
    this.name = 'GeminiServiceError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

const MODEL_NAME = 'gemini-helium';
const REQUEST_TIMEOUT_MS = 30000;

const GeminiPayloadSchema = z.object({
  summaryTitle: z.string().optional(),
  handoverSummary: z.string().optional(),
  reportedFacts: z.array(z.string()).optional(),
  missingInformation: z.array(z.string()).optional(),
  unknownInformation: z.array(z.string()).optional(),
  reportedHazards: z.array(z.string()).optional(),
  capabilityCategoriesToVerify: z.array(z.string()).optional(),
  victimCountExtracted: z.number().nullable().optional(),
  incidentType: z.string().optional(),
  priorityIndicator: z.string().optional(),
});

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeoutPromise = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new GeminiServiceError(
          'Gemini extraction timed out before returning a response. Please retry or save for manual review.',
          504,
          'GEMINI_TIMEOUT'
        )
      );
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

let cachedClient: GoogleGenAI | null = null;
let cachedKey: string | undefined;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) {
    throw new GeminiServiceError(
      'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets to enable AI-assisted incident extraction.',
      503,
      'GEMINI_KEY_MISSING'
    );
  }
  if (!cachedClient || cachedKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    cachedKey = apiKey;
  }
  return cachedClient;
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim());
}

const SYSTEM_INSTRUCTION = `You are TraumaBridge AI, an emergency dispatch information-structuring assistant for road crash incident reports.

STRICT SAFETY RULES:
1. Extract ONLY facts explicitly stated in the caller's report and structured form fields.
2. NEVER diagnose medical conditions, name injuries that were not visibly described (e.g., do not say "traumatic brain injury" if the report only says "head impact"), speculate on outcomes, or give autonomous medical treatment instructions.
3. Explicitly separate confirmed reported facts from missing information (important details absent from the report that a human dispatcher should ask) and unknown/unconfirmed details.
4. For capabilityCategoriesToVerify, choose ONLY from the allowed enum values representing hospital trauma-care capability categories that a HUMAN dispatcher should verify based on reported warning signs (never as a clinical diagnosis). Always include "general_trauma" when a crash victim is reported.
5. Keep handoverSummary concise (2 to 4 crisp sentences), factual, neutral, and prefixed with clear attribution language like "Reported:" / "Unconfirmed:" where appropriate.
6. Return strictly valid JSON matching the requested schema.`;

const EXTRACTION_JSON_SCHEMA = {
  type: 'object',
  properties: {
    summaryTitle: {
      type: 'string',
      description: 'Short factual headline under 10 words summarizing the reported crash.',
    },
    handoverSummary: {
      type: 'string',
      description:
        'Concise 2-4 sentence emergency handover summary separating reported facts from unconfirmed details, without diagnosing injuries.',
    },
    reportedFacts: {
      type: 'array',
      items: { type: 'string' },
      description: 'Bullet list of facts explicitly stated in the report.',
    },
    missingInformation: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Important dispatch/handover details missing from the report that a human responder should clarify.',
    },
    unknownInformation: {
      type: 'array',
      items: { type: 'string' },
      description: 'Specific items explicitly mentioned as unknown, unconfirmed, or uncertain.',
    },
    reportedHazards: {
      type: 'array',
      items: { type: 'string' },
      description:
        'Scene hazards explicitly mentioned (e.g., fire, smoke, traffic obstruction, trapped vehicle). Empty array if none stated.',
    },
    capabilityCategoriesToVerify: {
      type: 'array',
      items: {
        type: 'string',
        enum: ALL_CAPABILITY_CODES,
      },
      description:
        'Hospital capability categories a human dispatcher should verify based on reported signs (not a diagnosis).',
    },
    victimCountExtracted: {
      type: ['integer', 'null'],
      description: 'Number of victims stated in the report text, or null if unclear.',
    },
    incidentType: {
      type: 'string',
      description: 'Plain-language crash category (e.g., Multi-vehicle collision, Pedestrian collision, Two-wheeler crash).',
    },
    priorityIndicator: {
      type: 'string',
      enum: ['Critical Alert', 'High Priority', 'Standard Review', 'Unassessed'],
      description:
        'Non-clinical dispatch review urgency label based solely on reported warning signs (subject to human confirmation).',
    },
  },
  required: [
    'summaryTitle',
    'handoverSummary',
    'reportedFacts',
    'missingInformation',
    'unknownInformation',
    'reportedHazards',
    'capabilityCategoriesToVerify',
    'victimCountExtracted',
    'incidentType',
    'priorityIndicator',
  ],
};

function sanitizeCapabilities(values: unknown): CapabilityCode[] {
  if (!Array.isArray(values)) return ['general_trauma'];
  const allowed = new Set<string>(ALL_CAPABILITY_CODES);
  const cleaned = values.filter(
    (v): v is CapabilityCode => typeof v === 'string' && allowed.has(v)
  );
  if (cleaned.length === 0) return ['general_trauma'];
  return Array.from(new Set(cleaned));
}

function sanitizeStringArray(values: unknown): string[] {
  if (!Array.isArray(values)) return [];
  return values
    .filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim())
    .slice(0, 12);
}

function sanitizePriority(value: unknown): PriorityIndicator {
  const allowed: PriorityIndicator[] = [
    'Critical Alert',
    'High Priority',
    'Standard Review',
    'Unassessed',
  ];
  if (typeof value === 'string' && allowed.includes(value as PriorityIndicator)) {
    return value as PriorityIndicator;
  }
  return 'Standard Review';
}

export interface ExtractionInput {
  locationText: string;
  victimCount: number;
  incidentDateTime: string;
  reportedWarningSigns: string[];
  description: string;
}

export function parseAndValidateGeminiJson(
  rawText: string | undefined,
  processingTimeMs = 1
): AIExtractionResult {
  const trimmed = rawText?.trim();
  if (!trimmed) {
    throw new GeminiServiceError(
      'Gemini returned an empty response for incident extraction.',
      502,
      'GEMINI_EMPTY_RESPONSE'
    );
  }

  let rawParsed: unknown;
  try {
    rawParsed = JSON.parse(trimmed);
  } catch {
    throw new GeminiServiceError(
      'Gemini returned malformed JSON that could not be parsed.',
      502,
      'GEMINI_INVALID_JSON'
    );
  }

  const validated = GeminiPayloadSchema.safeParse(rawParsed);
  if (!validated.success) {
    throw new GeminiServiceError(
      'Gemini returned JSON that did not match the expected extraction structure.',
      502,
      'GEMINI_INVALID_SCHEMA'
    );
  }

  const parsed = validated.data;
  const capabilityCategoriesToVerify = sanitizeCapabilities(
    parsed.capabilityCategoriesToVerify
  );

  return {
    source: 'gemini-api',
    model: MODEL_NAME,
    extractedAt: new Date().toISOString(),
    processingTimeMs,
    summaryTitle:
      typeof parsed.summaryTitle === 'string' && parsed.summaryTitle.trim()
        ? parsed.summaryTitle.trim()
        : 'Reported Road Crash Incident',
    handoverSummary:
      typeof parsed.handoverSummary === 'string' && parsed.handoverSummary.trim()
        ? parsed.handoverSummary.trim()
        : 'No summary returned. Review original incident report manually.',
    reportedFacts: sanitizeStringArray(parsed.reportedFacts),
    missingInformation: sanitizeStringArray(parsed.missingInformation),
    unknownInformation: sanitizeStringArray(parsed.unknownInformation),
    reportedHazards: sanitizeStringArray(parsed.reportedHazards),
    capabilityCategoriesToVerify,
    victimCountExtracted:
      typeof parsed.victimCountExtracted === 'number' &&
      Number.isFinite(parsed.victimCountExtracted)
        ? Math.max(0, Math.round(parsed.victimCountExtracted))
        : null,
    incidentType:
      typeof parsed.incidentType === 'string' && parsed.incidentType.trim()
        ? parsed.incidentType.trim()
        : 'Unclassified road incident',
    priorityIndicator: sanitizePriority(parsed.priorityIndicator),
    safetyDisclaimer:
      'AI-assisted extraction only. Does not constitute a medical diagnosis, triage order, or clinical recommendation. Mandatory human verification required before dispatch decisions.',
  };
}

export async function extractIncidentIntelligence(
  input: ExtractionInput
): Promise<AIExtractionResult> {
  const ai = getGeminiClient();
  const start = Date.now();

  const prompt = [
    'Analyze the following road crash incident report and extract structured facts for human emergency handover.',
    `Reported Location: ${input.locationText}`,
    `Reported Victim Count: ${input.victimCount}`,
    `Reported Date/Time: ${input.incidentDateTime}`,
    `Checked Visible Warning Signs: ${
      input.reportedWarningSigns.length > 0
        ? input.reportedWarningSigns.join('; ')
        : 'None checked'
    }`,
    `Incident Description:\n"""\n${input.description}\n"""`,
    'Remember: DO NOT diagnose injuries or invent facts not present above. Clearly distinguish reported facts from missing and unknown information.',
  ].join('\n\n');

  let lastError: unknown;
  const maxAttempts = 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const interaction = await withTimeout(
        ai.interactions.create({
          model: MODEL_NAME,
          input: prompt,
          system_instruction: SYSTEM_INSTRUCTION,
          generation_config: {
            thinking_level: 'minimal',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: EXTRACTION_JSON_SCHEMA,
          },
          store: false,
        }),
        REQUEST_TIMEOUT_MS
      );

      const processingTimeMs = Math.max(1, Date.now() - start);
      return parseAndValidateGeminiJson(interaction.output_text, processingTimeMs);
    } catch (err: unknown) {
      lastError = err;
      if (err instanceof GeminiServiceError) {
        if (err.code === 'GEMINI_KEY_MISSING') throw err;
      }
      const message = err instanceof Error ? err.message : String(err);
      const isTransient =
        message.includes('503') ||
        message.includes('500') ||
        message.includes('UNAVAILABLE') ||
        message.includes('fetch failed') ||
        message.includes('ETIMEDOUT') ||
        (err instanceof GeminiServiceError && err.code === 'GEMINI_TIMEOUT');
      if (attempt < maxAttempts && isTransient) {
        await new Promise((r) => setTimeout(r, 450 * attempt));
        continue;
      }
      break;
    }
  }

  if (lastError instanceof GeminiServiceError) {
    throw lastError;
  }

  const rawMsg = lastError instanceof Error ? lastError.message : 'Unknown Gemini API error';
  if (rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED') || rawMsg.includes('403')) {
    throw new GeminiServiceError(
      'Gemini API authentication failed. Please verify GEMINI_API_KEY in Settings > Secrets.',
      403,
      'GEMINI_AUTH_ERROR'
    );
  }
  if (rawMsg.includes('RESOURCE_EXHAUSTED') || rawMsg.includes('429')) {
    throw new GeminiServiceError(
      'Gemini API rate limit or quota exceeded. Please try again shortly or verify billing quota.',
      429,
      'GEMINI_QUOTA_ERROR'
    );
  }
  console.error('Gemini extraction upstream failure:', rawMsg);
  throw new GeminiServiceError(
    'AI extraction service returned an error. Please retry or save the incident for manual review.',
    502,
    'GEMINI_UPSTREAM_ERROR'
  );
}
