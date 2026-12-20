import {
  CAPABILITY_LABELS,
  WARNING_SIGN_OPTIONS,
  type CapabilityCode,
  type Coordinates,
  type FacilityMatch,
  type HospitalFacility,
} from './types.ts';

const EARTH_RADIUS_KM = 6371;
const URBAN_ROAD_FACTOR = 1.25; // Approximate city road detour multiplier (simulated)
const AVG_URBAN_SPEED_KMPH = 26; // Simulated urban emergency transit average (not live traffic)
const STALE_SNAPSHOT_MINUTES = 60;

export function haversineDistanceKm(a: Coordinates, b: Coordinates): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Derive fallback capability flags strictly from user-checked warning signs
 * when AI extraction has not yet run or returned empty capabilities.
 */
export function deriveCapabilitiesFromSigns(warningSigns: string[]): CapabilityCode[] {
  const caps = new Set<CapabilityCode>(['general_trauma']);
  for (const label of warningSigns) {
    const match = WARNING_SIGN_OPTIONS.find(
      (opt) => opt.label.toLowerCase() === label.toLowerCase() || opt.id === label
    );
    if (match?.mappedCapability) {
      caps.add(match.mappedCapability);
    }
  }
  return Array.from(caps);
}

/**
 * Transparent weighted trauma-facility ranking algorithm.
 * Total Score (100 pts max):
 *  - Capability Match: 50 pts (fraction of flagged categories supported)
 *  - Simulated Availability: 30 pts (ICU + ER vs victim count + theatre + blood reserve)
 *  - Estimated Distance: 20 pts (linear decay from <=2 km to >=25 km)
 *
 * Also computes data confidence ('High' | 'Medium' | 'Low') and suitability flag
 * so stale snapshots, missing coordinates, or unavailable facilities are clearly disclosed.
 */
export function matchHospitals(params: {
  hospitals: HospitalFacility[];
  incidentCoordinates: Coordinates | null;
  victimCount: number;
  requiredCapabilities: CapabilityCode[];
  referenceTimeIso?: string;
}): {
  matches: FacilityMatch[];
  processingTimeMs: number;
  noSuitableFacility: boolean;
} {
  const start = Date.now();
  const {
    hospitals,
    incidentCoordinates,
    victimCount,
    requiredCapabilities,
    referenceTimeIso,
  } = params;
  const effectiveCaps: CapabilityCode[] =
    requiredCapabilities.length > 0 ? Array.from(new Set(requiredCapabilities)) : ['general_trauma'];
  const safeVictims = Math.max(1, Math.round(victimCount || 1));
  const refMs = referenceTimeIso ? Date.parse(referenceTimeIso) : Date.now();

  const matches: FacilityMatch[] = hospitals.map((hospital) => {
    const matchedCapabilities = effectiveCaps.filter((cap) =>
      hospital.capabilities.includes(cap)
    );
    const missingCapabilities = effectiveCaps.filter(
      (cap) => !hospital.capabilities.includes(cap)
    );

    // 1. Capability Score (0–50 pts)
    const capRatio = matchedCapabilities.length / effectiveCaps.length;
    const capabilityScore = Math.round(capRatio * 50 * 10) / 10;

    // 2. Simulated Availability Score (0–30 pts)
    const avail = hospital.simulatedAvailability;
    const erRatio = Math.min(1, Math.max(0, avail.erBaysAvailable) / Math.max(1, safeVictims));
    const icuRatio = Math.min(
      1,
      Math.max(0, avail.icuBedsAvailable) / Math.max(1, Math.ceil(safeVictims * 0.5))
    );
    const theatreScore =
      avail.operatingTheatresReady >= 2 ? 6 : avail.operatingTheatresReady === 1 ? 4 : 0;
    const bloodScore =
      avail.bloodBankStatus === 'Adequate (Simulated)'
        ? 4
        : avail.bloodBankStatus === 'Limited (Simulated)'
          ? 2
          : 0.5;
    const availabilityScore =
      Math.round((erRatio * 10 + icuRatio * 10 + theatreScore + bloodScore) * 10) / 10;

    // 3. Distance Score (0–20 pts)
    let distanceKm = 0;
    let estimatedRoadKm = 0;
    let estimatedMinutes = 0;
    let distanceScore = 10; // Neutral score if no coordinates provided

    if (incidentCoordinates) {
      distanceKm =
        Math.round(haversineDistanceKm(incidentCoordinates, hospital.coordinates) * 100) / 100;
      estimatedRoadKm = Math.round(distanceKm * URBAN_ROAD_FACTOR * 10) / 10;
      estimatedMinutes = Math.max(3, Math.round((estimatedRoadKm / AVG_URBAN_SPEED_KMPH) * 60));

      if (estimatedRoadKm <= 2) {
        distanceScore = 20;
      } else if (estimatedRoadKm >= 25) {
        distanceScore = 0;
      } else {
        distanceScore = Math.round(((25 - estimatedRoadKm) / 23) * 20 * 10) / 10;
      }
    }

    const totalScore = Math.round((capabilityScore + availabilityScore + distanceScore) * 10) / 10;

    // Freshness & confidence evaluation
    const updatedMs = Date.parse(hospital.lastUpdated);
    const hasValidTimestamp = Number.isFinite(updatedMs);
    const ageMinutes =
      hasValidTimestamp && Number.isFinite(refMs)
        ? Math.max(0, (refMs - updatedMs) / 60000)
        : Number.POSITIVE_INFINITY;
    const isStaleData = !hasValidTimestamp || ageMinutes > STALE_SNAPSHOT_MINUTES;

    const confidenceReasons: string[] = [];
    let confidencePenalty = 0;
    if (!incidentCoordinates) {
      confidencePenalty += 1;
      confidenceReasons.push('Incident coordinates missing — proximity could not be computed.');
    }
    if (!hasValidTimestamp) {
      confidencePenalty += 2;
      confidenceReasons.push('Facility capacity timestamp is missing or invalid.');
    } else if (ageMinutes > STALE_SNAPSHOT_MINUTES) {
      confidencePenalty += 1;
      confidenceReasons.push(
        `Simulated capacity snapshot is stale (${Math.round(ageMinutes)} min old; threshold ${STALE_SNAPSHOT_MINUTES} min).`
      );
    }
    if (missingCapabilities.length > 0) {
      confidenceReasons.push(
        `Facility lacks ${missingCapabilities.length} of ${effectiveCaps.length} flagged capability categories.`
      );
    }
    if (confidenceReasons.length === 0) {
      confidenceReasons.push(
        'Coordinates pinned and simulated capacity snapshot within freshness window (still requires human confirmation).'
      );
    }

    const confidence: FacilityMatch['confidence'] =
      confidencePenalty >= 2 ? 'Low' : confidencePenalty === 1 ? 'Medium' : 'High';

    const hasCapacity = avail.erBaysAvailable > 0 || avail.icuBedsAvailable > 0;
    const isSuitable = matchedCapabilities.length > 0 && hasCapacity && capRatio >= 0.5;

    const reasons: string[] = [];
    reasons.push(
      `Capability (50 pts): supports ${matchedCapabilities.length} of ${effectiveCaps.length} flagged categories (${
        matchedCapabilities.map((c) => CAPABILITY_LABELS[c]).join(', ') || 'None'
      }) → ${capabilityScore}/50.`
    );
    reasons.push(
      `Availability (30 pts): ${avail.erBaysAvailable}/${avail.erBaysTotal} ER bays, ${avail.icuBedsAvailable}/${avail.icuBedsTotal} ICU beds, ${avail.operatingTheatresReady} OR ready, Blood: ${avail.bloodBankStatus} for ${safeVictims} reported victim${
        safeVictims === 1 ? '' : 's'
      } → ${availabilityScore}/30.`
    );
    if (incidentCoordinates) {
      reasons.push(
        `Distance (20 pts): estimated road distance ~${estimatedRoadKm} km (~${estimatedMinutes} min simulated transit; straight-line ${distanceKm.toFixed(
          1
        )} km) → ${distanceScore}/20.`
      );
    } else {
      reasons.push(
        'Distance (20 pts): coordinates not pinned; assigned neutral proximity score → 10/20.'
      );
    }

    const caveats: string[] = [];
    if (!isSuitable) {
      caveats.push(
        'Marked unsuitable: lacks at least 50% of flagged capability categories or reports zero available ER/ICU capacity.'
      );
    }
    if (missingCapabilities.length > 0) {
      caveats.push(
        `Missing flagged capability categories: ${missingCapabilities
          .map((c) => CAPABILITY_LABELS[c])
          .join(', ')}.`
      );
    }
    if (isStaleData) {
      caveats.push(
        hasValidTimestamp
          ? `Stale simulated snapshot (${Math.round(ageMinutes)} min old) — confidence reduced to ${confidence}.`
          : 'Missing/invalid capacity timestamp — confidence reduced to Low.'
      );
    }
    if (avail.bloodBankStatus === 'Critical (Simulated)') {
      caveats.push(
        'Simulated blood bank status is Critical — human dispatcher must confirm alternatives.'
      );
    } else if (avail.bloodBankStatus === 'Limited (Simulated)') {
      caveats.push('Simulated blood bank status is Limited.');
    }
    if (avail.erBaysAvailable === 0 && avail.icuBedsAvailable === 0) {
      caveats.push('Zero ER bays and zero ICU beds available in simulated snapshot.');
    } else if (avail.erBaysAvailable < safeVictims) {
      caveats.push(
        `Simulated open ER bays (${avail.erBaysAvailable}) are fewer than reported victims (${safeVictims}); consider splitting dispatch.`
      );
    }
    if (avail.operatingTheatresReady === 0) {
      caveats.push('No operating theatres flagged ready in simulated snapshot.');
    }

    return {
      hospitalId: hospital.id,
      hospitalName: hospital.name,
      hospitalCode: hospital.code,
      area: hospital.area,
      traumaLevel: hospital.traumaLevel,
      isSimulated: true,
      coordinates: hospital.coordinates,
      totalScore,
      distanceKm,
      estimatedRoadKm,
      estimatedMinutes,
      breakdown: {
        capabilityScore,
        availabilityScore,
        distanceScore,
      },
      matchedCapabilities,
      missingCapabilities,
      availabilitySnapshot: avail,
      lastUpdated: hospital.lastUpdated,
      confidence,
      confidenceReasons,
      isSuitable,
      isStaleData,
      reasons,
      caveats,
    };
  });

  // Deterministic tie-breaking:
  // 1) totalScore desc, 2) capabilityScore desc, 3) fewer missing caps,
  // 4) shorter estimatedRoadKm asc, 5) hospitalCode lexicographic asc
  matches.sort((a, b) => {
    if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
    if (b.breakdown.capabilityScore !== a.breakdown.capabilityScore) {
      return b.breakdown.capabilityScore - a.breakdown.capabilityScore;
    }
    if (a.missingCapabilities.length !== b.missingCapabilities.length) {
      return a.missingCapabilities.length - b.missingCapabilities.length;
    }
    if (a.estimatedRoadKm !== b.estimatedRoadKm) {
      return a.estimatedRoadKm - b.estimatedRoadKm;
    }
    return a.hospitalCode.localeCompare(b.hospitalCode);
  });

  const noSuitableFacility = matches.every((m) => !m.isSuitable);
  const processingTimeMs = Math.max(1, Date.now() - start);
  return { matches, processingTimeMs, noSuitableFacility };
}
