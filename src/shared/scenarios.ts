import type { DemoScenario, IncidentRecord } from './types.ts';
import { SIMULATED_HOSPITALS } from './hospitals.ts';
import { deriveCapabilitiesFromSigns, matchHospitals } from './matching.ts';

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: 'scenario-guindy-pileup',
    title: 'Guindy Flyover Multi-Vehicle Crash',
    subtitle: 'Complete report · 3 victims · head impact & heavy bleeding reported',
    isSimulated: true,
    locationText: 'Kathipara Flyover eastbound ramp, Guindy, Chennai',
    coordinates: { lat: 13.0072, lng: 80.2028 },
    victimCount: 3,
    reportedWarningSigns: [
      'Unresponsive or altered consciousness',
      'Visible head or facial impact',
      'Heavy visible bleeding',
      'Person trapped inside vehicle',
    ],
    description:
      'SIMULATED REPORT: Caller states a sedan collided with a stationary delivery van on the eastbound ramp of Kathipara Flyover near Guindy. Three occupants appear involved. One adult driver is reportedly trapped behind the steering wheel and unresponsive with visible bleeding near the forehead. A second passenger is seated on the divider holding their left forearm. Traffic is slowing behind the vehicles. Caller did not mention ages, exact vehicle fuel leak status, or whether fire services are already on site.',
    expectedCoreFields: ['location', 'victims', 'incident_type', 'warning_signs', 'hazards'],
    expectedMissingConcepts: ['age', 'fire', 'fuel', 'time'],
    expectedPrimaryCapabilities: ['neurosurgery', 'ct_scan', 'blood_bank', 'general_trauma'],
    expectedNotes: 'Tests multi-victim capacity scaling and neurological + blood reserve capability ranking.',
  },
  {
    id: 'scenario-adyar-pedestrian',
    title: 'Adyar Signal Pedestrian Collision',
    subtitle: 'Warning signs · 1 child victim · breathing difficulty & limb deformity',
    isSimulated: true,
    locationText: 'LB Road signal intersection, Adyar, Chennai',
    coordinates: { lat: 13.0012, lng: 80.2565 },
    victimCount: 1,
    reportedWarningSigns: [
      'Child / minor involved',
      'Breathing difficulty or noisy airway',
      'Visible limb deformity or inability to move',
    ],
    description:
      'SIMULATED REPORT: Bystander reports a two-wheeler struck a school-aged child near the pedestrian crossing at Adyar LB Road signal. The child is awake but reportedly crying and struggling to breathe normally, with a visibly bent right leg. Bystanders have stopped traffic around the child. Exact age of the child, whether a parent or guardian is present, and whether the rider was also injured are unknown.',
    expectedCoreFields: ['location', 'victims', 'incident_type', 'warning_signs'],
    expectedMissingConcepts: ['age', 'guardian', 'rider', 'bleeding'],
    expectedPrimaryCapabilities: ['pediatric_trauma', 'airway_management', 'orthopedics'],
    expectedNotes: 'Tests pediatric capability filtering and distinguishing known facts from missing rider/guardian details.',
  },
  {
    id: 'scenario-tambaram-burn',
    title: 'Tambaram Highway Fuel Tanker Collision',
    subtitle: 'Burn exposure · 2 victims · smoke & incomplete highway marker',
    isSimulated: true,
    locationText: 'GST Road highway segment near Tambaram, Chennai South',
    coordinates: { lat: 12.9278, lng: 80.1182 },
    victimCount: 2,
    reportedWarningSigns: [
      'Fire, smoke, or visible burn exposure',
      'Heavy visible bleeding',
      'Breathing difficulty or noisy airway',
    ],
    description:
      'SIMULATED REPORT: Passing motorist reports a motorcycle slid into a small commercial truck near GST Road Tambaram, causing visible smoke and localized flame near the roadside. Two people are reported near the shoulder; one appears to have burn marks on both arms and is coughing heavily, and the other has leg bleeding. Fire department arrival status, exact direction/lane marker, and exact substance burning are not confirmed.',
    expectedCoreFields: ['location', 'victims', 'incident_type', 'warning_signs', 'hazards'],
    expectedMissingConcepts: ['fire', 'substance', 'lane', 'age'],
    expectedPrimaryCapabilities: ['burn_care', 'airway_management', 'blood_bank'],
    expectedNotes: 'Tests burn-unit capability weighting vs distance trade-off.',
  },
  {
    id: 'scenario-incomplete-bystander',
    title: 'Incomplete Bystander Call (Minimal Details)',
    subtitle: 'Incomplete report · missing exact count, landmarks, and hazard status',
    isSimulated: true,
    locationText: 'Near an overpass along Anna Salai, Chennai',
    coordinates: { lat: 13.0418, lng: 80.2341 },
    victimCount: 1,
    reportedWarningSigns: [],
    description:
      'SIMULATED REPORT: Hurried caller disconnected after saying someone fell off a scooter near an overpass on Anna Salai and looked hurt. No mention of bleeding, consciousness, helmet use, traffic blockage, or exact pillar number.',
    expectedCoreFields: ['location', 'victims', 'incident_type'],
    expectedMissingConcepts: ['bleeding', 'consciousness', 'helmet', 'pillar'],
    expectedPrimaryCapabilities: ['general_trauma'],
    expectedNotes: 'Tests whether missing handover fields are explicitly separated from reported facts without inventing injuries.',
  },
  {
    id: 'scenario-mass-casualty-bus',
    title: 'Velachery Bypass Multi-Victim Van Collision',
    subtitle: 'Multiple victims (6) · orthopedic & bleeding signs · capacity stress',
    isSimulated: true,
    locationText: 'Velachery 100 Feet Bypass Road near Vijayanagar',
    coordinates: { lat: 12.9806, lng: 80.218 },
    victimCount: 6,
    reportedWarningSigns: [
      'Heavy visible bleeding',
      'Visible limb deformity or inability to move',
      'Reported chest impact or severe pain',
    ],
    description:
      'SIMULATED REPORT: Security guard reports a commuter van struck a concrete median divider on Velachery Bypass Road. Six passengers are visible outside or near the van; two report chest pain, one has heavy bleeding from the leg, and three have visible arm or leg injuries and cannot walk. Exact vehicle count, ages, and whether any passengers remain inside the rear cabin are unconfirmed.',
    expectedCoreFields: ['location', 'victims', 'incident_type', 'warning_signs'],
    expectedMissingConcepts: ['age', 'cabin', 'vehicle'],
    expectedPrimaryCapabilities: ['general_trauma', 'orthopedics', 'blood_bank', 'cardiac_resuscitation'],
    expectedNotes: 'Tests ER/ICU availability scaling when victim count approaches or exceeds single-facility ER bay counts.',
  },
  {
    id: 'scenario-cardiac-chest-impact',
    title: 'Egmore Junction Steering-Wheel Chest Impact',
    subtitle: 'Cardiac warning sign · 1 victim · concise report',
    isSimulated: true,
    locationText: 'Egmore Pantheon Rd Junction, Chennai',
    coordinates: { lat: 13.0715, lng: 80.2571 },
    victimCount: 1,
    reportedWarningSigns: [
      'Reported chest impact or severe pain',
      'Breathing difficulty or noisy airway',
    ],
    description:
      'SIMULATED REPORT: Traffic constable reports a low-speed car impact into a barricade at Pantheon Rd junction. The driver is conscious but gripping their chest, reporting severe chest tightness and short breaths after hitting the steering wheel. Seatbelt/airbag deployment status and medical history are unknown.',
    expectedCoreFields: ['location', 'victims', 'incident_type', 'warning_signs'],
    expectedMissingConcepts: ['seatbelt', 'airbag', 'history', 'age'],
    expectedPrimaryCapabilities: ['cardiac_resuscitation', 'airway_management', 'general_trauma'],
    expectedNotes: 'Tests cardiac resuscitation prioritization without generating a clinical diagnosis.',
  },
];

export function buildInitialSeededIncidents(): IncidentRecord[] {
  const s1 = DEMO_SCENARIOS[0];
  const s1Caps = deriveCapabilitiesFromSigns(s1.reportedWarningSigns);
  const s1Match = matchHospitals({
    hospitals: SIMULATED_HOSPITALS,
    incidentCoordinates: s1.coordinates,
    victimCount: s1.victimCount,
    requiredCapabilities: s1Caps,
  });

  const s2 = DEMO_SCENARIOS[1];
  const s2Caps = deriveCapabilitiesFromSigns(s2.reportedWarningSigns);
  const s2Match = matchHospitals({
    hospitals: SIMULATED_HOSPITALS,
    incidentCoordinates: s2.coordinates,
    victimCount: s2.victimCount,
    requiredCapabilities: s2Caps,
  });

  return [
    {
      id: 'seed-demo-001',
      referenceCode: 'TB-DEMO-001',
      isSimulated: true,
      locationText: s1.locationText,
      coordinates: s1.coordinates,
      victimCount: s1.victimCount,
      incidentDateTime: '2026-12-20T04:10:00.000Z',
      reportedWarningSigns: s1.reportedWarningSigns,
      description: s1.description,
      status: 'Awaiting Verification',
      selectedHospitalId: s1Match.matches[0]?.hospitalId ?? null,
      createdAt: '2026-12-20T04:12:00.000Z',
      updatedAt: '2026-12-20T04:12:00.000Z',
      extractionStatus: 'manual_pending',
      extractionError: null,
      aiExtraction: null,
      matchedFacilities: s1Match.matches,
      matchingProcessingTimeMs: s1Match.processingTimeMs,
      matchingBasisCapabilities: s1Caps,
      humanVerification: {
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        notes:
          'Preloaded simulated demonstration record. Click "Run AI Extraction" inside the incident detail view to execute live Gemini analysis.',
      },
    },
    {
      id: 'seed-demo-002',
      referenceCode: 'TB-DEMO-002',
      isSimulated: true,
      locationText: s2.locationText,
      coordinates: s2.coordinates,
      victimCount: s2.victimCount,
      incidentDateTime: '2026-12-20T04:25:00.000Z',
      reportedWarningSigns: s2.reportedWarningSigns,
      description: s2.description,
      status: 'Reported',
      selectedHospitalId: s2Match.matches[0]?.hospitalId ?? null,
      createdAt: '2026-12-20T04:26:00.000Z',
      updatedAt: '2026-12-20T04:26:00.000Z',
      extractionStatus: 'manual_pending',
      extractionError: null,
      aiExtraction: null,
      matchedFacilities: s2Match.matches,
      matchingProcessingTimeMs: s2Match.processingTimeMs,
      matchingBasisCapabilities: s2Caps,
      humanVerification: {
        verified: false,
        verifiedBy: '',
        verifiedAt: null,
        notes:
          'Preloaded simulated demonstration record awaiting live AI extraction and human dispatcher verification.',
      },
    },
  ];
}
