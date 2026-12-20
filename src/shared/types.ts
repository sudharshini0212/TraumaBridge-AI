export type CapabilityCode =
  | 'general_trauma'
  | 'airway_management'
  | 'neurosurgery'
  | 'orthopedics'
  | 'burn_care'
  | 'cardiac_resuscitation'
  | 'pediatric_trauma'
  | 'vascular_surgery'
  | 'ct_scan'
  | 'blood_bank'
  | 'icu_ventilation';

export const CAPABILITY_LABELS: Record<CapabilityCode, string> = {
  general_trauma: 'General Trauma Bay',
  airway_management: 'Airway Management',
  neurosurgery: 'Neurosurgery / Head Trauma',
  orthopedics: 'Orthopedic Stabilization',
  burn_care: 'Burn Care Unit',
  cardiac_resuscitation: 'Cardiac Resuscitation',
  pediatric_trauma: 'Pediatric Trauma Support',
  vascular_surgery: 'Vascular / Bleeding Control',
  ct_scan: 'CT / Emergency Imaging',
  blood_bank: 'Blood Bank Access',
  icu_ventilation: 'ICU / Ventilation Support',
};

export const ALL_CAPABILITY_CODES = Object.keys(CAPABILITY_LABELS) as CapabilityCode[];

export interface Coordinates {
  lat: number;
  lng: number;
}

export type IncidentStatus =
  | 'Reported'
  | 'Awaiting Verification'
  | 'Verified & Ready'
  | 'Dispatch Coordinated'
  | 'Closed';

export const INCIDENT_STATUSES: IncidentStatus[] = [
  'Reported',
  'Awaiting Verification',
  'Verified & Ready',
  'Dispatch Coordinated',
  'Closed',
];

export const ALLOWED_STATUS_TRANSITIONS: Record<IncidentStatus, IncidentStatus[]> = {
  Reported: ['Reported', 'Awaiting Verification', 'Verified & Ready', 'Closed'],
  'Awaiting Verification': [
    'Awaiting Verification',
    'Verified & Ready',
    'Dispatch Coordinated',
    'Closed',
  ],
  'Verified & Ready': [
    'Verified & Ready',
    'Dispatch Coordinated',
    'Awaiting Verification',
    'Closed',
  ],
  'Dispatch Coordinated': [
    'Dispatch Coordinated',
    'Closed',
    'Awaiting Verification',
  ],
  Closed: ['Closed', 'Awaiting Verification'],
};

export type PriorityIndicator = 'Critical Alert' | 'High Priority' | 'Standard Review' | 'Unassessed';

export interface ReportedWarningSign {
  id: string;
  label: string;
  mappedCapability?: CapabilityCode;
}

export const WARNING_SIGN_OPTIONS: ReportedWarningSign[] = [
  { id: 'unconscious', label: 'Unresponsive or altered consciousness', mappedCapability: 'neurosurgery' },
  { id: 'head_impact', label: 'Visible head or facial impact', mappedCapability: 'ct_scan' },
  { id: 'heavy_bleeding', label: 'Heavy visible bleeding', mappedCapability: 'blood_bank' },
  { id: 'breathing_difficulty', label: 'Breathing difficulty or noisy airway', mappedCapability: 'airway_management' },
  { id: 'suspected_fracture', label: 'Visible limb deformity or inability to move', mappedCapability: 'orthopedics' },
  { id: 'burn_exposure', label: 'Fire, smoke, or visible burn exposure', mappedCapability: 'burn_care' },
  { id: 'child_involved', label: 'Child / minor involved', mappedCapability: 'pediatric_trauma' },
  { id: 'trapped_vehicle', label: 'Person trapped inside vehicle', mappedCapability: 'general_trauma' },
  { id: 'chest_impact', label: 'Reported chest impact or severe pain', mappedCapability: 'cardiac_resuscitation' },
];

export interface SimulatedAvailability {
  icuBedsAvailable: number;
  icuBedsTotal: number;
  erBaysAvailable: number;
  erBaysTotal: number;
  operatingTheatresReady: number;
  ambulanceUnitsReady: number;
  bloodBankStatus: 'Adequate (Simulated)' | 'Limited (Simulated)' | 'Critical (Simulated)';
}

export interface HospitalFacility {
  id: string;
  code: string;
  name: string;
  area: string;
  addressNote: string;
  isSimulated: true;
  coordinates: Coordinates;
  traumaLevel: 'Level 1 (Simulated)' | 'Level 2 (Simulated)' | 'Level 3 (Simulated)';
  capabilities: CapabilityCode[];
  emergencyServices: string[];
  simulatedAvailability: SimulatedAvailability;
  lastUpdated: string;
}

export interface AIExtractionResult {
  source: 'gemini-api';
  model: string;
  extractedAt: string;
  processingTimeMs: number;
  summaryTitle: string;
  handoverSummary: string;
  reportedFacts: string[];
  missingInformation: string[];
  unknownInformation: string[];
  reportedHazards: string[];
  capabilityCategoriesToVerify: CapabilityCode[];
  victimCountExtracted: number | null;
  incidentType: string;
  priorityIndicator: PriorityIndicator;
  safetyDisclaimer: string;
}

export interface FacilityMatchBreakdown {
  capabilityScore: number; // max 50
  availabilityScore: number; // max 30
  distanceScore: number; // max 20
}

export interface FacilityMatch {
  hospitalId: string;
  hospitalName: string;
  hospitalCode: string;
  area: string;
  traumaLevel: string;
  isSimulated: true;
  coordinates: Coordinates;
  totalScore: number; // 0-100
  distanceKm: number; // straight-line haversine
  estimatedRoadKm: number; // straight-line * 1.25 urban factor
  estimatedMinutes: number; // simulated estimate
  breakdown: FacilityMatchBreakdown;
  matchedCapabilities: CapabilityCode[];
  missingCapabilities: CapabilityCode[];
  availabilitySnapshot: SimulatedAvailability;
  lastUpdated: string;
  confidence: 'High' | 'Medium' | 'Low';
  confidenceReasons: string[];
  isSuitable: boolean;
  isStaleData: boolean;
  reasons: string[];
  caveats: string[];
}

export interface HumanVerification {
  verified: boolean;
  verifiedBy: string;
  verifiedAt: string | null;
  notes: string;
}

export interface IncidentRecord {
  id: string;
  referenceCode: string;
  isSimulated: boolean;
  locationText: string;
  coordinates: Coordinates | null;
  victimCount: number;
  incidentDateTime: string;
  reportedWarningSigns: string[];
  description: string;
  status: IncidentStatus;
  selectedHospitalId: string | null;
  createdAt: string;
  updatedAt: string;
  extractionStatus: 'completed' | 'failed' | 'manual_pending';
  extractionError: string | null;
  aiExtraction: AIExtractionResult | null;
  matchedFacilities: FacilityMatch[];
  matchingProcessingTimeMs: number;
  matchingBasisCapabilities: CapabilityCode[];
  humanVerification: HumanVerification;
}

export interface LocationPreset {
  id: string;
  label: string;
  area: string;
  coordinates: Coordinates;
}

export interface DemoScenario {
  id: string;
  title: string;
  subtitle: string;
  isSimulated: true;
  locationText: string;
  coordinates: Coordinates;
  victimCount: number;
  reportedWarningSigns: string[];
  description: string;
  expectedCoreFields: string[];
  expectedMissingConcepts: string[];
  expectedPrimaryCapabilities: CapabilityCode[];
  expectedNotes: string;
}

export interface ScenarioEvaluationResult {
  scenarioId: string;
  title: string;
  isSimulated: true;
  status: 'success' | 'error';
  errorMessage?: string;
  processingTime: {
    extractionMs: number;
    matchingMs: number;
    totalMs: number;
  };
  completeness: {
    fieldsPresent: string[];
    fieldsMissing: string[];
    scorePercent: number;
  };
  missingInfoCheck: {
    expectedMissingConcepts: string[];
    detectedMissingItems: string[];
    matchedConcepts: string[];
    missedConcepts: string[];
    conceptsFlaggedCount: number;
    conceptsTotalCount: number;
  };
  facilityMatching: {
    topFacilityId: string | null;
    topFacilityName: string | null;
    topFacilityScore: number | null;
    topFacilityDistanceKm: number | null;
    requiredCapabilitiesMatched: number;
    requiredCapabilitiesTotal: number;
    alignmentPercent: number;
    expectedCapabilities: CapabilityCode[];
    matchedCapabilities: CapabilityCode[];
  };
  aiExtraction: AIExtractionResult | null;
  topThreeMatches: FacilityMatch[];
  testedAt: string;
}

export interface DeterministicTestResult {
  id: string;
  category:
    | 'matching-capability'
    | 'matching-availability'
    | 'matching-distance'
    | 'matching-stale-data'
    | 'matching-tie-breaker'
    | 'matching-no-suitable'
    | 'ai-invalid-output'
    | 'backend-validation';
  title: string;
  isSimulated: true;
  passed: boolean;
  processingTimeMs: number;
  summary: string;
  details: string;
}

export interface HealthResponse {
  status: 'ok';
  geminiConfigured: boolean;
  storageMode: 'local-file-json';
  incidentCount: number;
  timestamp: string;
}
