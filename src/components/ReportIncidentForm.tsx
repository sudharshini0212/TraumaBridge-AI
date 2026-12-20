import { useState, type FormEvent } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, MapPin, RotateCcw, Send } from 'lucide-react';
import { CHENNAI_LOCATION_PRESETS } from '../shared/hospitals.ts';
import {
  WARNING_SIGN_OPTIONS,
  type Coordinates,
  type DemoScenario,
  type HospitalFacility,
  type IncidentRecord,
} from '../shared/types.ts';
import { ApiError, submitIncident } from '../lib/api.ts';
import { OsmMap } from './OsmMap.tsx';

interface ReportIncidentFormProps {
  hospitals: HospitalFacility[];
  scenarios: DemoScenario[];
  geminiConfigured: boolean | null;
  onIncidentCreated: (incident: IncidentRecord) => void;
}

function getLocalDateTimeValue(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(
    now.getHours()
  )}:${pad(now.getMinutes())}`;
}

export function ReportIncidentForm({
  hospitals,
  scenarios,
  geminiConfigured,
  onIncidentCreated,
}: ReportIncidentFormProps) {
  const [locationText, setLocationText] = useState('');
  const [coordinates, setCoordinates] = useState<Coordinates | null>(
    CHENNAI_LOCATION_PRESETS[0].coordinates
  );
  const [victimCount, setVictimCount] = useState<string>('1');
  const [incidentDateTime, setIncidentDateTime] = useState<string>(getLocalDateTimeValue());
  const [warningSigns, setWarningSigns] = useState<string[]>([]);
  const [description, setDescription] = useState('');
  const [isSimulated, setIsSimulated] = useState(false);

  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [progressStep, setProgressStep] = useState<string>('');
  const [submitError, setSubmitError] = useState<{
    message: string;
    canSaveManual: boolean;
    isDuplicate?: boolean;
  } | null>(null);

  function loadScenario(scenario: DemoScenario) {
    setLocationText(scenario.locationText);
    setCoordinates(scenario.coordinates);
    setVictimCount(String(scenario.victimCount));
    setIncidentDateTime(getLocalDateTimeValue());
    setWarningSigns([...scenario.reportedWarningSigns]);
    setDescription(scenario.description);
    setIsSimulated(true);
    setValidationErrors({});
    setSubmitError(null);
  }

  function resetForm() {
    setLocationText('');
    setCoordinates(CHENNAI_LOCATION_PRESETS[0].coordinates);
    setVictimCount('1');
    setIncidentDateTime(getLocalDateTimeValue());
    setWarningSigns([]);
    setDescription('');
    setIsSimulated(false);
    setValidationErrors({});
    setSubmitError(null);
  }

  function toggleWarningSign(label: string) {
    setWarningSigns((prev) =>
      prev.includes(label) ? prev.filter((item) => item !== label) : [...prev, label]
    );
  }

  function validate(): boolean {
    const errors: Record<string, string> = {};
    if (locationText.trim().length < 3) {
      errors.locationText = 'Enter a specific road, junction, or landmark (at least 3 characters).';
    }
    const parsedVictims = Number(victimCount);
    if (!Number.isInteger(parsedVictims) || parsedVictims < 1 || parsedVictims > 200) {
      errors.victimCount = 'Enter a whole number of reported victims between 1 and 200.';
    }
    if (!incidentDateTime || !Number.isFinite(Date.parse(incidentDateTime))) {
      errors.incidentDateTime = 'Provide a valid date and time for the incident.';
    }
    if (description.trim().length < 15) {
      errors.description =
        'Provide at least 15 characters describing what was reported so handover facts can be extracted.';
    }
    setValidationErrors(errors);
    return Object.keys(errors).length === 0;
  }

  async function executeSubmit(allowManualFallback: boolean, allowDuplicate = false) {
    if (!validate()) return;
    setSubmitting(true);
    setSubmitError(null);
    setProgressStep(
      allowManualFallback
        ? 'Saving incident for manual review and computing baseline matches...'
        : 'Sending report to server for AI extraction and facility matching...'
    );

    try {
      const isoDate = new Date(incidentDateTime).toISOString();
      const created = await submitIncident({
        locationText: locationText.trim(),
        coordinates,
        victimCount: Number(victimCount),
        incidentDateTime: isoDate,
        reportedWarningSigns: warningSigns,
        description: description.trim(),
        isSimulated,
        allowManualFallback,
        allowDuplicate,
      });
      setProgressStep('Incident saved.');
      onIncidentCreated(created);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [key, msgs] of Object.entries(err.fieldErrors)) {
            if (msgs?.[0]) mapped[key] = msgs[0];
          }
          setValidationErrors(mapped);
        }
        setSubmitError({
          message: err.message,
          canSaveManual: Boolean(err.canSaveManual),
          isDuplicate: err.status === 409 || err.code === 'DUPLICATE_INCIDENT',
        });
      } else {
        setSubmitError({
          message: 'Network error while submitting incident. Please check the server and retry.',
          canSaveManual: true,
        });
      }
    } finally {
      setSubmitting(false);
      setProgressStep('');
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    void executeSubmit(false);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
            Report Crash Incident
          </h1>
          <p className="mt-1 text-sm text-slate-600 max-w-2xl">
            Record reported facts from the scene or caller. Server-side AI structures handover details
            without diagnosing injuries, then ranks simulated trauma-care facilities transparently.
          </p>
        </div>
        <button
          type="button"
          onClick={resetForm}
          className="inline-flex items-center gap-2 self-start lg:self-auto px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Clear Form
        </button>
      </div>

      {geminiConfigured === false && (
        <div
          role="alert"
          className="flex items-start gap-3 p-4 rounded-md bg-amber-50 border border-amber-200 text-sm text-amber-950"
        >
          <AlertTriangle className="w-4 h-4 mt-0.5 text-amber-700 shrink-0" />
          <div>
            <p className="font-semibold">Gemini API key not detected on server</p>
            <p className="mt-0.5 text-amber-900">
              Live AI extraction requires <code className="font-mono text-xs">GEMINI_API_KEY</code> in
              Settings &gt; Secrets. Submitting now will let you save the report for manual review with
              baseline simulated hospital matching.
            </p>
          </div>
        </div>
      )}

      {/* Predefined Scenario Quick-Load Bar */}
      <div className="space-y-2.5">
        <div className="text-xs font-medium text-slate-600">
          Load a simulated demonstration scenario
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {scenarios.map((scenario, idx) => (
            <button
              key={scenario.id}
              type="button"
              onClick={() => loadScenario(scenario)}
              className="text-left p-3.5 rounded-md bg-white border border-slate-200 hover:border-[#1E3A5F] hover:bg-slate-50 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1E3A5F]"
            >
              <div className="text-xs font-mono text-slate-500">
                Scenario 0{idx + 1} · Simulated
              </div>
              <div className="mt-1 text-sm font-semibold text-[#0F1E36] leading-snug">
                {scenario.title}
              </div>
              <div className="mt-1 text-xs text-slate-600 line-clamp-2">
                {scenario.subtitle}
              </div>
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} noValidate className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left column: Form Fields */}
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-md p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-[#0F1E36]">Incident Details</h2>
            <label className="inline-flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isSimulated}
                onChange={(e) => setIsSimulated(e.target.checked)}
                className="rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
              />
              Mark as simulated test entry
            </label>
          </div>

          <div>
            <label
              htmlFor="incident-location"
              className="block text-sm font-medium text-[#0F1E36] mb-1.5"
            >
              Incident location <span className="text-[#B91C1C]">*</span>
            </label>
            <input
              id="incident-location"
              type="text"
              value={locationText}
              onChange={(e) => {
                setLocationText(e.target.value);
                if (validationErrors.locationText) {
                  setValidationErrors((p) => ({ ...p, locationText: '' }));
                }
              }}
              placeholder="e.g., Kathipara Flyover eastbound ramp, Guindy, Chennai"
              aria-invalid={Boolean(validationErrors.locationText)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            />
            {validationErrors.locationText && (
              <p className="mt-1 text-xs text-[#B91C1C]" role="alert">
                {validationErrors.locationText}
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="victim-count"
                className="block text-sm font-medium text-[#0F1E36] mb-1.5"
              >
                Number of reported victims <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="victim-count"
                type="number"
                min={1}
                max={200}
                step={1}
                value={victimCount}
                onChange={(e) => {
                  setVictimCount(e.target.value);
                  if (validationErrors.victimCount) {
                    setValidationErrors((p) => ({ ...p, victimCount: '' }));
                  }
                }}
                aria-invalid={Boolean(validationErrors.victimCount)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
              {validationErrors.victimCount && (
                <p className="mt-1 text-xs text-[#B91C1C]" role="alert">
                  {validationErrors.victimCount}
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="incident-datetime"
                className="block text-sm font-medium text-[#0F1E36] mb-1.5"
              >
                Incident date and time <span className="text-[#B91C1C]">*</span>
              </label>
              <input
                id="incident-datetime"
                type="datetime-local"
                value={incidentDateTime}
                onChange={(e) => {
                  setIncidentDateTime(e.target.value);
                  if (validationErrors.incidentDateTime) {
                    setValidationErrors((p) => ({ ...p, incidentDateTime: '' }));
                  }
                }}
                aria-invalid={Boolean(validationErrors.incidentDateTime)}
                className="w-full px-3.5 py-2.5 text-sm font-mono tabular-nums bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
              />
              {validationErrors.incidentDateTime && (
                <p className="mt-1 text-xs text-[#B91C1C]" role="alert">
                  {validationErrors.incidentDateTime}
                </p>
              )}
            </div>
          </div>

          <fieldset>
            <legend className="block text-sm font-medium text-[#0F1E36] mb-2">
              Reported visible injuries or warning signs
              <span className="ml-1.5 text-xs font-normal text-slate-500">
                (observed reports only, not medical diagnoses)
              </span>
            </legend>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {WARNING_SIGN_OPTIONS.map((opt) => {
                const checked = warningSigns.includes(opt.label);
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start gap-2.5 px-3 py-2.5 rounded-md border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'border-[#1E3A5F] bg-[#F0F4F8] text-[#0F1E36] font-medium'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleWarningSign(opt.label)}
                      className="mt-0.5 rounded border-slate-300 text-[#1E3A5F] focus:ring-[#1E3A5F]"
                    />
                    <span>{opt.label}</span>
                  </label>
                );
              })}
            </div>
          </fieldset>

          <div>
            <div className="flex items-baseline justify-between mb-1.5">
              <label
                htmlFor="incident-description"
                className="block text-sm font-medium text-[#0F1E36]"
              >
                Incident description <span className="text-[#B91C1C]">*</span>
              </label>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {description.length} / 4000
              </span>
            </div>
            <textarea
              id="incident-description"
              rows={5}
              maxLength={4000}
              value={description}
              onChange={(e) => {
                setDescription(e.target.value);
                if (validationErrors.description) {
                  setValidationErrors((p) => ({ ...p, description: '' }));
                }
              }}
              placeholder="Describe what the caller or bystander reported: vehicles involved, visible condition, hazards (fire, traffic, trapped persons), and explicitly note anything unknown."
              aria-invalid={Boolean(validationErrors.description)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F] leading-relaxed"
            />
            {validationErrors.description && (
              <p className="mt-1 text-xs text-[#B91C1C]" role="alert">
                {validationErrors.description}
              </p>
            )}
          </div>

          {submitError && (
            <div
              role="alert"
              className="p-4 rounded-md bg-red-50 border border-red-200 text-sm text-red-950 space-y-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 mt-0.5 text-[#B91C1C] shrink-0" />
                <div>
                  <p className="font-semibold">
                    {submitError.isDuplicate
                      ? 'Possible Duplicate Incident Detected'
                      : 'Incident Submission Error'}
                  </p>
                  <p className="mt-0.5 text-xs leading-relaxed text-red-900">
                    {submitError.message}
                  </p>
                </div>
              </div>
              {submitError.isDuplicate && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void executeSubmit(false, true)}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] rounded-md hover:bg-[#1E3A5F] transition-colors"
                  >
                    Submit Anyway as Separate Incident
                  </button>
                </div>
              )}
              {submitError.canSaveManual && (
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void executeSubmit(false)}
                    className="px-3.5 py-2 text-xs font-medium text-white bg-[#0F1E36] rounded-md hover:bg-[#1E3A5F] transition-colors"
                  >
                    Retry AI Extraction
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void executeSubmit(true)}
                    className="px-3.5 py-2 text-xs font-medium text-[#0F1E36] bg-white border border-slate-300 rounded-md hover:bg-slate-50 transition-colors"
                  >
                    Save for Manual Review (No AI Output)
                  </button>
                </div>
              )}
            </div>
          )}

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-slate-100">
            <p className="text-xs text-slate-500">
              AI assists with structured handover only. Human verification is mandatory.
            </p>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-60 disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <Send className="w-4 h-4" />
                  Submit Incident
                </>
              )}
            </button>
          </div>

          {progressStep && (
            <div className="text-xs font-medium text-[#1E3A5F] flex items-center gap-2">
              <CheckCircle2 className="w-3.5 h-3.5" />
              {progressStep}
            </div>
          )}
        </div>

        {/* Right column: Location Coordinates & OpenStreetMap Picker */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-md p-6 space-y-4">
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-semibold text-[#0F1E36]">Pin Location on Map</h2>
            <span className="text-xs text-slate-500 font-mono tabular-nums">
              {coordinates
                ? `${coordinates.lat.toFixed(4)}, ${coordinates.lng.toFixed(4)}`
                : 'Not pinned'}
            </span>
          </div>

          <div>
            <label
              htmlFor="preset-location"
              className="block text-xs font-medium text-slate-600 mb-1.5"
            >
              Quick Chennai corridor presets
            </label>
            <select
              id="preset-location"
              value=""
              onChange={(e) => {
                const preset = CHENNAI_LOCATION_PRESETS.find((p) => p.id === e.target.value);
                if (preset) {
                  setCoordinates(preset.coordinates);
                  if (!locationText.trim()) setLocationText(preset.label);
                }
              }}
              className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
            >
              <option value="">Select a corridor preset...</option>
              {CHENNAI_LOCATION_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label} ({preset.area})
                </option>
              ))}
            </select>
          </div>

          <OsmMap
            heightClass="h-72"
            hospitals={hospitals}
            pickerCoordinates={coordinates}
            onPickCoordinates={(coords) => setCoordinates(coords)}
          />

          <div className="flex items-start gap-2 text-xs text-slate-600 leading-relaxed pt-1">
            <MapPin className="w-3.5 h-3.5 mt-0.5 text-[#1E3A5F] shrink-0" />
            <p>
              Navy squares mark <strong className="font-medium text-[#0F1E36]">simulated</strong>{' '}
              trauma-care facilities. Distance estimates use straight-line Haversine distance with a
              1.25× urban road factor (not live traffic routing).
            </p>
          </div>
        </div>
      </form>
    </div>
  );
}
