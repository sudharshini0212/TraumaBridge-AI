import { useMemo, useState } from 'react';
import {
  ALL_CAPABILITY_CODES,
  CAPABILITY_LABELS,
  type CapabilityCode,
  type HospitalFacility,
  type IncidentRecord,
} from '../shared/types.ts';
import { OsmMap } from './OsmMap.tsx';

interface FacilitiesMapViewProps {
  hospitals: HospitalFacility[];
  disclaimer: string;
  incidents: IncidentRecord[];
  onSelectIncident: (incidentId: string) => void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function FacilitiesMapView({
  hospitals,
  disclaimer,
  incidents,
  onSelectIncident,
}: FacilitiesMapViewProps) {
  const [selectedCap, setSelectedCap] = useState<'ALL' | CapabilityCode>('ALL');
  const [selectedHospitalId, setSelectedHospitalId] = useState<string | null>(null);

  const filteredHospitals = useMemo(() => {
    if (selectedCap === 'ALL') return hospitals;
    return hospitals.filter((h) => h.capabilities.includes(selectedCap));
  }, [hospitals, selectedCap]);

  return (
    <div className="space-y-6">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
          OpenStreetMap &amp; Simulated Facilities
        </h1>
        <p className="mt-1 text-sm text-slate-600 max-w-3xl">{disclaimer}</p>
      </div>

      {/* Capability Filter Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <label htmlFor="capability-filter" className="text-xs font-medium text-slate-600">
            Filter by capability category:
          </label>
          <select
            id="capability-filter"
            value={selectedCap}
            onChange={(e) => setSelectedCap(e.target.value as 'ALL' | CapabilityCode)}
            className="px-3 py-1.5 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
          >
            <option value="ALL">All Simulated Facilities ({hospitals.length})</option>
            {ALL_CAPABILITY_CODES.map((code) => (
              <option key={code} value={code}>
                {CAPABILITY_LABELS[code]}
              </option>
            ))}
          </select>
        </div>

        <div className="text-xs text-slate-500">
          Navy square: Simulated facility · Red circle: Submitted incident
        </div>
      </div>

      <OsmMap
        heightClass="h-[420px]"
        hospitals={filteredHospitals}
        incidents={incidents}
        selectedHospitalId={selectedHospitalId}
        onSelectHospital={(id) => setSelectedHospitalId(id)}
        onSelectIncident={onSelectIncident}
      />

      {/* Simulated Hospitals Directory Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#0F1E36]">
            Simulated Trauma-Care Directory ({filteredHospitals.length})
          </h2>
          <span className="text-xs text-slate-500">Fictional demonstration dataset</span>
        </div>

        <div className="divide-y divide-slate-200">
          {filteredHospitals.map((h) => {
            const isSelected = h.id === selectedHospitalId;
            return (
              <div
                key={h.id}
                onClick={() => setSelectedHospitalId(h.id)}
                className={`p-4 sm:p-5 cursor-pointer transition-colors grid grid-cols-1 lg:grid-cols-12 gap-4 min-w-0 ${
                  isSelected ? 'bg-[#F0F4F8]' : 'bg-white hover:bg-slate-50'
                }`}
              >
                <div className="lg:col-span-4 min-w-0">
                  <div className="text-xs font-mono text-slate-500 break-words">
                    {h.code} · {h.traumaLevel}
                  </div>
                  <div className="font-semibold text-[#0F1E36] mt-0.5 leading-snug break-words">
                    {h.name}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5 break-words">{h.addressNote}</div>
                </div>

                <div className="lg:col-span-4 min-w-0 text-xs text-slate-700 leading-relaxed break-words">
                  <div className="text-[11px] font-semibold text-slate-500 mb-1">
                    Simulated Capabilities
                  </div>
                  {h.capabilities.map((c) => CAPABILITY_LABELS[c]).join(' · ')}
                </div>

                <div className="lg:col-span-4 min-w-0 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-2 gap-3 text-xs">
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">ER Bays (Sim)</div>
                    <div className="font-mono tabular-nums mt-0.5">
                      <span className="font-semibold text-[#0F1E36]">
                        {h.simulatedAvailability.erBaysAvailable}
                      </span>
                      <span className="text-slate-400">/{h.simulatedAvailability.erBaysTotal}</span>
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-semibold text-slate-500">ICU Beds (Sim)</div>
                    <div className="font-mono tabular-nums mt-0.5">
                      <span className="font-semibold text-[#0F1E36]">
                        {h.simulatedAvailability.icuBedsAvailable}
                      </span>
                      <span className="text-slate-400">/{h.simulatedAvailability.icuBedsTotal}</span>
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">Blood Bank</div>
                    <div
                      className={`mt-0.5 break-words ${
                        h.simulatedAvailability.bloodBankStatus.startsWith('Critical')
                          ? 'text-[#991B1B] font-semibold'
                          : 'text-slate-700'
                      }`}
                    >
                      {h.simulatedAvailability.bloodBankStatus}
                    </div>
                  </div>
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-slate-500">Last Snapshot</div>
                    <div className="font-mono tabular-nums text-slate-500 mt-0.5">
                      {formatTimestamp(h.lastUpdated)}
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
