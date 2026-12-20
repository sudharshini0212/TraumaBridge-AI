import type {
  DemoScenario,
  DeterministicTestResult,
  HealthResponse,
  HospitalFacility,
  IncidentRecord,
  IncidentStatus,
  ScenarioEvaluationResult,
} from '../shared/types.ts';

export class ApiError extends Error {
  status: number;
  code?: string;
  canSaveManual?: boolean;
  existingIncidentId?: string;
  existingReferenceCode?: string;
  fieldErrors?: Record<string, string[]>;

  constructor(
    message: string,
    status: number,
    options?: {
      code?: string;
      canSaveManual?: boolean;
      existingIncidentId?: string;
      existingReferenceCode?: string;
      fieldErrors?: Record<string, string[]>;
    }
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = options?.code;
    this.canSaveManual = options?.canSaveManual;
    this.existingIncidentId = options?.existingIncidentId;
    this.existingReferenceCode = options?.existingReferenceCode;
    this.fieldErrors = options?.fieldErrors;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });

  let data: Record<string, unknown> = {};
  try {
    data = await res.json();
  } catch {
    data = {};
  }

  if (!res.ok) {
    throw new ApiError(
      typeof data.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`,
      res.status,
      {
        code: typeof data.code === 'string' ? data.code : undefined,
        canSaveManual: Boolean(data.canSaveManual),
        existingIncidentId:
          typeof data.existingIncidentId === 'string' ? data.existingIncidentId : undefined,
        existingReferenceCode:
          typeof data.existingReferenceCode === 'string' ? data.existingReferenceCode : undefined,
        fieldErrors: data.fieldErrors as Record<string, string[]> | undefined,
      }
    );
  }

  return data as T;
}

export async function fetchHealth(): Promise<HealthResponse> {
  return request<HealthResponse>('/api/health');
}

export async function fetchHospitals(): Promise<{
  isSimulated: boolean;
  disclaimer: string;
  hospitals: HospitalFacility[];
}> {
  return request('/api/hospitals');
}

export async function fetchScenarios(): Promise<{
  isSimulated: boolean;
  scenarios: DemoScenario[];
}> {
  return request('/api/scenarios');
}

export async function fetchIncidents(): Promise<IncidentRecord[]> {
  const res = await request<{ incidents: IncidentRecord[] }>('/api/incidents');
  return res.incidents;
}

export interface CreateIncidentPayload {
  locationText: string;
  coordinates: { lat: number; lng: number } | null;
  victimCount: number;
  incidentDateTime: string;
  reportedWarningSigns: string[];
  description: string;
  isSimulated?: boolean;
  allowManualFallback?: boolean;
  allowDuplicate?: boolean;
}

export async function submitIncident(
  payload: CreateIncidentPayload
): Promise<IncidentRecord> {
  const res = await request<{ incident: IncidentRecord }>('/api/incidents', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.incident;
}

export async function runIncidentExtraction(id: string): Promise<IncidentRecord> {
  const res = await request<{ incident: IncidentRecord }>(
    `/api/incidents/${encodeURIComponent(id)}/extract`,
    { method: 'POST' }
  );
  return res.incident;
}

export async function updateIncidentRecord(
  id: string,
  payload: {
    status?: IncidentStatus;
    selectedHospitalId?: string | null;
    humanVerification?: {
      verified?: boolean;
      verifiedBy?: string;
      notes?: string;
    };
  }
): Promise<IncidentRecord> {
  const res = await request<{ incident: IncidentRecord }>(
    `/api/incidents/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }
  );
  return res.incident;
}

export async function deleteIncidentRecord(id: string): Promise<void> {
  await request(`/api/incidents/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    headers: { 'X-Confirm-Destructive': 'true' },
  });
}

export async function reseedDemoIncidents(): Promise<IncidentRecord[]> {
  const res = await request<{ incidents: IncidentRecord[] }>('/api/incidents/reseed', {
    method: 'POST',
    headers: { 'X-Confirm-Destructive': 'true' },
  });
  return res.incidents;
}

export async function runDeterministicEvaluation(): Promise<{
  isSimulated: boolean;
  executedAt: string;
  summary: { total: number; passed: number; failed: number };
  results: DeterministicTestResult[];
}> {
  return request('/api/evaluate/deterministic', { method: 'POST' });
}

export async function runScenarioEvaluation(scenarioIds?: string[]): Promise<{
  isSimulated: boolean;
  disclaimer: string;
  executedAt: string;
  results: ScenarioEvaluationResult[];
}> {
  return request('/api/evaluate', {
    method: 'POST',
    body: JSON.stringify(scenarioIds ? { scenarioIds } : {}),
  });
}
