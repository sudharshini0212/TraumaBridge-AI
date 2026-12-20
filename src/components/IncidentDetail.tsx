import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCheck,
  Loader2,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  CAPABILITY_LABELS,
  INCIDENT_STATUSES,
  type HospitalFacility,
  type IncidentRecord,
  type IncidentStatus,
} from '../shared/types.ts';
import {
  deleteIncidentRecord,
  runIncidentExtraction,
  updateIncidentRecord,
} from '../lib/api.ts';
import { OsmMap } from './OsmMap.tsx';

interface IncidentDetailProps {
  incident: IncidentRecord;
  hospitals: HospitalFacility[];
  onUpdated: (record: IncidentRecord) => void;
  onDeleted: (id: string) => void;
}

function formatDateTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function IncidentDetail({
  incident,
  hospitals,
  onUpdated,
  onDeleted,
}: IncidentDetailProps) {
  const [status, setStatus] = useState<IncidentStatus>(incident.status);
  const [verifierName, setVerifierName] = useState(incident.humanVerification.verifiedBy);
  const [verificationNotes, setVerificationNotes] = useState(incident.humanVerification.notes);
  const [verified, setVerified] = useState(incident.humanVerification.verified);
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(
    incident.selectedHospitalId
  );

  const [saving, setSaving] = useState(false);
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setStatus(incident.status);
    setVerifierName(incident.humanVerification.verifiedBy);
    setVerificationNotes(incident.humanVerification.notes);
    setVerified(incident.humanVerification.verified);
    setSelectedHospitalId(incident.selectedHospitalId);
    setSaveFeedback(null);
    setActionError(null);
    setConfirmDelete(false);
    // Reset editable draft state only when switching to a different incident record.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incident.id]);

  useEffect(() => {
    setSelectedHospitalId(incident.selectedHospitalId);
  }, [incident.selectedHospitalId]);

  async function handleSaveVerification() {
    setActionError(null);
    setSaveFeedback(null);

    if (verified && !verifierName.trim()) {
      setActionError('Enter the responder name in "Verified by" before marking this incident as verified.');
      return;
    }

    if (status === 'Dispatch Coordinated' && !verified) {
      setActionError(
        'Human verification must be confirmed before moving an incident to "Dispatch Coordinated".'
      );
      return;
    }

    setSaving(true);
    try {
      const updated = await updateIncidentRecord(incident.id, {
        status,
        selectedHospitalId,
        humanVerification: {
          verified,
          verifiedBy: verifierName.trim(),
          notes: verificationNotes.trim(),
        },
      });
      onUpdated(updated);
      setStatus(updated.status);
      setVerifierName(updated.humanVerification.verifiedBy);
      setVerificationNotes(updated.humanVerification.notes);
      setVerified(updated.humanVerification.verified);
      setSaveFeedback('Verification and coordination status saved.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSelectHospital(hospitalId: string) {
    setSelectedHospitalId(hospitalId);
    setActionError(null);
    try {
      const updated = await updateIncidentRecord(incident.id, {
        selectedHospitalId: hospitalId,
      });
      onUpdated(updated);
      setSaveFeedback('Receiving facility selection updated (simulated).');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to select facility.');
    }
  }

  async function handleRunExtraction() {
    setExtracting(true);
    setActionError(null);
    setSaveFeedback(null);
    try {
      const updated = await runIncidentExtraction(incident.id);
      onUpdated(updated);
      setSaveFeedback('Live Gemini extraction and facility re-ranking completed.');
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'AI extraction failed.');
    } finally {
      setExtracting(false);
    }
  }

  async function handleDelete() {
    setActionError(null);
    try {
      await deleteIncidentRecord(incident.id);
      onDeleted(incident.id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Failed to delete incident.');
    }
  }

  const ai = incident.aiExtraction;
  const topMatches = incident.matchedFacilities;

  return (
    <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
      {/* Header Summary Bar */}
      <div className="p-6 border-b border-slate-200 flex flex-col lg:flex-row lg:items-start justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 font-mono">
            <span className="font-semibold text-[#0F1E36]">{incident.referenceCode}</span>
            <span aria-hidden="true">·</span>
            <span>{incident.isSimulated ? 'Simulated Demo Record' : 'Reported Incident'}</span>
            <span aria-hidden="true">·</span>
            <span>{formatDateTime(incident.incidentDateTime)}</span>
            <span aria-hidden="true">·</span>
            <span>
              {incident.victimCount} victim{incident.victimCount === 1 ? '' : 's'}
            </span>
          </div>
          <h2 className="text-xl font-semibold text-[#0F1E36] leading-snug">
            {ai ? ai.summaryTitle : incident.locationText}
          </h2>
          <p className="text-sm text-slate-600">{incident.locationText}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={extracting}
            onClick={() => void handleRunExtraction()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0F1E36] rounded-md hover:bg-[#1E3A5F] disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            {extracting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                Running AI...
              </>
            ) : (
              <>
                <Sparkles className="w-3.5 h-3.5" />
                {ai ? 'Re-run AI Extraction' : 'Run AI Extraction'}
              </>
            )}
          </button>

          {!confirmDelete ? (
            <button
              type="button"
              onClick={() => setConfirmDelete(true)}
              aria-label="Delete incident"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-white border border-slate-300 rounded-md hover:text-[#B91C1C] hover:border-red-300 transition-colors"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Delete
            </button>
          ) : (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="px-3 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B]"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmDelete(false)}
                className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {actionError && (
        <div
          role="alert"
          className="mx-6 mt-4 p-3.5 rounded-md bg-red-50 border border-red-200 text-xs text-red-950 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 text-[#B91C1C] shrink-0 mt-0.5" />
          <span>{actionError}</span>
        </div>
      )}

      {saveFeedback && (
        <div
          role="status"
          className="mx-6 mt-4 p-3 rounded-md bg-slate-50 border border-slate-200 text-xs text-[#0F1E36] flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 text-[#16A34A] shrink-0" />
          <span>{saveFeedback}</span>
        </div>
      )}

      {/* Main Content Split: Incident Intelligence & Human Verification */}
      <div className="grid grid-cols-1 xl:grid-cols-12 divide-y xl:divide-y-0 xl:divide-x divide-slate-200">
        {/* Left: AI Handover Summary & Reported vs Missing */}
        <div className="xl:col-span-7 p-6 space-y-6">
          {/* Original Caller Report */}
          <section className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500">Original Incident Report</h3>
            <p className="text-sm text-slate-800 leading-relaxed">{incident.description}</p>
            {incident.reportedWarningSigns.length > 0 && (
              <div className="pt-1 text-xs text-slate-600">
                <span className="font-medium text-[#0F1E36]">Reported warning signs: </span>
                {incident.reportedWarningSigns.join(' · ')}
              </div>
            )}
          </section>

          <hr className="border-slate-100" />

          {/* AI-Assisted Handover */}
          <section className="space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-base font-semibold text-[#0F1E36]">
                AI-Assisted Emergency Handover
              </h3>
              {ai && (
                <span className="text-xs font-mono tabular-nums text-slate-500">
                  {ai.model} · {ai.processingTimeMs} ms · {ai.incidentType}
                </span>
              )}
            </div>

            {ai ? (
              <div className="space-y-5">
                <div className="p-4 rounded-md bg-[#F6F8FB] border border-slate-200 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#0F1E36]">
                      Review Priority: {ai.priorityIndicator}
                    </span>
                    <span className="text-slate-500">
                      Non-diagnostic dispatch review indicator
                    </span>
                  </div>
                  <p className="text-sm text-[#0F1E36] leading-relaxed">{ai.handoverSummary}</p>
                  <p className="text-xs text-slate-500 pt-1">{ai.safetyDisclaimer}</p>
                </div>

                {/* Facts vs Missing / Unknown */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-2">
                    <h4 className="text-xs font-semibold text-[#0F1E36]">
                      Reported Facts ({ai.reportedFacts.length})
                    </h4>
                    {ai.reportedFacts.length > 0 ? (
                      <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                        {ai.reportedFacts.map((fact, idx) => (
                          <li key={idx} className="leading-snug">
                            {fact}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-slate-500">No explicit facts extracted.</p>
                    )}
                  </div>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <h4 className="text-xs font-semibold text-[#991B1B]">
                        Missing Information to Verify ({ai.missingInformation.length})
                      </h4>
                      {ai.missingInformation.length > 0 ? (
                        <ul className="space-y-1.5 text-sm text-slate-700 list-disc pl-4">
                          {ai.missingInformation.map((item, idx) => (
                            <li key={idx} className="leading-snug">
                              {item}
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-xs text-slate-500">No missing items flagged.</p>
                      )}
                    </div>

                    {ai.unknownInformation.length > 0 && (
                      <div className="space-y-1.5 pt-1">
                        <h4 className="text-xs font-semibold text-slate-600">
                          Explicitly Unknown / Unconfirmed ({ai.unknownInformation.length})
                        </h4>
                        <ul className="space-y-1 text-xs text-slate-600 list-disc pl-4">
                          {ai.unknownInformation.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </div>

                {ai.reportedHazards.length > 0 && (
                  <div className="pt-2 text-xs text-slate-700 border-t border-slate-100">
                    <span className="font-semibold text-[#991B1B]">Reported scene hazards: </span>
                    {ai.reportedHazards.join(' · ')}
                  </div>
                )}

                <div className="pt-2 text-xs text-slate-700 border-t border-slate-100">
                  <span className="font-semibold text-[#0F1E36]">
                    Capability categories flagged for human verification:{' '}
                  </span>
                  {incident.matchingBasisCapabilities
                    .map((cap) => CAPABILITY_LABELS[cap])
                    .join(' · ')}
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-md bg-slate-50 border border-slate-200 space-y-2">
                <p className="text-sm font-medium text-[#0F1E36]">
                  {incident.extractionStatus === 'failed'
                    ? 'AI extraction did not complete.'
                    : 'AI extraction has not been executed yet for this record.'}
                </p>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {incident.extractionError ??
                    'Current facility matches are derived strictly from the checked warning signs and pinned coordinates. Click "Run AI Extraction" above to execute live Gemini structuring.'}
                </p>
              </div>
            )}
          </section>
        </div>

        {/* Right: Human Verification & Route Map */}
        <div className="xl:col-span-5 p-6 space-y-6 bg-[#FAFBFD]">
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <ClipboardCheck className="w-4 h-4 text-[#1E3A5F]" />
              <h3 className="text-base font-semibold text-[#0F1E36]">
                Human Verification &amp; Status
              </h3>
            </div>

            <div className="space-y-3">
              <div>
                <label
                  htmlFor="detail-status"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Response status
                </label>
                <select
                  id="detail-status"
                  value={status}
                  onChange={(e) => setStatus(e.target.value as IncidentStatus)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                >
                  {INCIDENT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="verifier-name"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Verified by (dispatcher / responder name)
                </label>
                <input
                  id="verifier-name"
                  type="text"
                  value={verifierName}
                  onChange={(e) => setVerifierName(e.target.value)}
                  placeholder="e.g., Duty Officer A. Kumar"
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <div>
                <label
                  htmlFor="verification-notes"
                  className="block text-xs font-medium text-slate-600 mb-1"
                >
                  Verification &amp; handover notes
                </label>
                <textarea
                  id="verification-notes"
                  rows={3}
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  placeholder="Document confirmed caller facts, capability checks, or handoff notes."
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
                />
              </div>

              <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer pt-1">
                <input
                  type="checkbox"
                  checked={verified}
                  onChange={(e) => setVerified(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                />
                <span>
                  I confirm a human responder reviewed these reported facts before any dispatch
                  coordination (no autonomous AI decision taken).
                </span>
              </label>

              {incident.humanVerification.verifiedAt && (
                <p className="text-xs font-mono text-slate-500">
                  Last verified: {formatDateTime(incident.humanVerification.verifiedAt)}
                </p>
              )}

              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveVerification()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1E3A5F] rounded-md hover:bg-[#0F1E36] disabled:opacity-60 transition-colors"
              >
                {saving ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    Saving...
                  </>
                ) : (
                  'Save Verification Update'
                )}
              </button>
            </div>
          </section>

          <hr className="border-slate-200" />

          <section className="space-y-2.5">
            <h4 className="text-xs font-semibold text-slate-600">
              Incident &amp; Simulated Facilities Map
            </h4>
            <OsmMap
              heightClass="h-56"
              hospitals={hospitals}
              activeIncident={incident}
              highlightedMatches={topMatches}
              selectedHospitalId={selectedHospitalId}
              onSelectHospital={(hospId) => void handleSelectHospital(hospId)}
            />
            <p className="text-[11px] text-slate-500">
              Dashed lines indicate straight-line corridor links to top ranked simulated facilities
              (plus any selected lower-ranked facility). Not live road navigation.
            </p>
          </section>
        </div>
      </div>

      {/* Transparent Facility Matching Section */}
      <div className="border-t border-slate-200 p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-baseline justify-between gap-2">
          <div>
            <h3 className="text-base font-semibold text-[#0F1E36]">
              Recommended Trauma-Care Facilities (SIMULATED)
            </h3>
            <p className="text-xs text-slate-600 mt-0.5">
              Ranked transparently out of 100 pts: Capability Match (50 pts) + Simulated
              Availability (30 pts) + Estimated Distance (20 pts). Not live hospital data.
            </p>
          </div>
          <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
            Matching time: {incident.matchingProcessingTimeMs} ms
          </span>
        </div>

        <div className="border border-slate-200 rounded-md overflow-hidden divide-y divide-slate-200">
          <div className="px-4 py-2.5 bg-[#F6F8FB] flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-slate-600">
            <span>Ranked Simulated Facilities ({topMatches.length})</span>
            <span className="font-normal text-slate-500">
              All availability figures and travel times are simulated
            </span>
          </div>

          {topMatches.map((match, idx) => {
            const isSelected = match.hospitalId === selectedHospitalId;
            return (
              <div
                key={match.hospitalId}
                data-facility-row={match.hospitalCode}
                className={`p-4 sm:p-5 space-y-4 min-w-0 transition-colors ${
                  isSelected ? 'bg-[#FEF2F2]/60' : 'bg-white hover:bg-slate-50/70'
                }`}
              >
                {/* Header Row: Facility Identity + Score + Action */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 min-w-0">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-mono text-slate-500 break-words leading-relaxed">
                      #{idx + 1} · {match.hospitalCode} · {match.traumaLevel} · Confidence:{' '}
                      {match.confidence}
                      {!match.isSuitable ? ' · Unsuitable' : ''} · Updated{' '}
                      {formatDateTime(match.lastUpdated)}
                    </div>
                    <h4 className="text-base font-semibold text-[#0F1E36] leading-snug break-words">
                      {match.hospitalName}
                    </h4>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-0.5">
                    <div className="text-left sm:text-right font-mono tabular-nums">
                      <div className="text-lg font-semibold text-[#0F1E36] leading-tight">
                        {match.totalScore.toFixed(1)}
                        <span className="text-xs font-normal text-slate-400"> / 100</span>
                      </div>
                      <div className="text-[11px] text-slate-500">Match Score</div>
                    </div>

                    <button
                      type="button"
                      onClick={() => void handleSelectHospital(match.hospitalId)}
                      className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors shrink-0 ${
                        isSelected
                          ? 'bg-[#B91C1C] text-white'
                          : 'bg-white border border-slate-300 text-[#0F1E36] hover:bg-slate-50'
                      }`}
                    >
                      {isSelected ? 'Selected (Sim)' : 'Select Facility'}
                    </button>
                  </div>
                </div>

                {/* Details Grid: Full-width reasons/warnings + breakdown + availability/distance */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 pt-3 border-t border-slate-100 min-w-0">
                  <div className="lg:col-span-7 min-w-0 space-y-2">
                    <ul className="space-y-1.5 text-xs text-slate-700 leading-relaxed">
                      {match.reasons.map((r, rIdx) => (
                        <li key={rIdx} className="break-words">
                          • {r}
                        </li>
                      ))}
                    </ul>
                    {match.caveats.length > 0 && (
                      <ul className="space-y-1 text-xs text-[#991B1B] leading-relaxed pt-1">
                        {match.caveats.map((c, cIdx) => (
                          <li key={cIdx} className="break-words">
                            ⚠ {c}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div className="lg:col-span-5 min-w-0 grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {/* Score Breakdown Bars */}
                    <div className="space-y-2 text-[11px] font-mono tabular-nums text-slate-600 min-w-0">
                      <div className="text-[11px] font-sans font-semibold text-slate-500">
                        Breakdown (C / A / D)
                      </div>
                      <div>
                        <div className="flex justify-between gap-2">
                          <span>Cap</span>
                          <span>{match.breakdown.capabilityScore}/50</span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-[#0F1E36]"
                            style={{ width: `${(match.breakdown.capabilityScore / 50) * 100}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between gap-2">
                          <span>Avail</span>
                          <span>{match.breakdown.availabilityScore}/30</span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-[#2C4F7C]"
                            style={{ width: `${(match.breakdown.availabilityScore / 30) * 100}%` }}
                          />
                        </div>
                      </div>
                      <div>
                        <div className="flex justify-between gap-2">
                          <span>Dist</span>
                          <span>{match.breakdown.distanceScore}/20</span>
                        </div>
                        <div className="h-1.5 bg-slate-100 rounded-sm overflow-hidden mt-0.5">
                          <div
                            className="h-full bg-[#64748B]"
                            style={{ width: `${(match.breakdown.distanceScore / 20) * 100}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    {/* Distance & Simulated Availability */}
                    <div className="space-y-2.5 text-xs min-w-0">
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold text-slate-500">
                          Est. Distance
                        </div>
                        <div className="font-mono tabular-nums text-[#0F1E36] font-medium mt-0.5">
                          {incident.coordinates
                            ? `~${match.estimatedRoadKm} km · ~${match.estimatedMinutes} min sim`
                            : 'No location pin'}
                        </div>
                      </div>
                      <div className="min-w-0 space-y-0.5 font-mono tabular-nums text-slate-700">
                        <div className="text-[11px] font-sans font-semibold text-slate-500">
                          Simulated Availability
                        </div>
                        <div>
                          ER: {match.availabilitySnapshot.erBaysAvailable}/
                          {match.availabilitySnapshot.erBaysTotal} · ICU:{' '}
                          {match.availabilitySnapshot.icuBedsAvailable}/
                          {match.availabilitySnapshot.icuBedsTotal}
                        </div>
                        <div
                          className={`break-words ${
                            match.availabilitySnapshot.bloodBankStatus.startsWith('Critical')
                              ? 'text-[#991B1B] font-semibold'
                              : 'text-slate-600'
                          }`}
                        >
                          Blood:{' '}
                          {match.availabilitySnapshot.bloodBankStatus.replace(' (Simulated)', '')}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
