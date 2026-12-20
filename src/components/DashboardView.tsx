import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Plus, RefreshCw, Search, X } from 'lucide-react';
import {
  INCIDENT_STATUSES,
  type HospitalFacility,
  type IncidentRecord,
  type IncidentStatus,
} from '../shared/types.ts';
import { IncidentDetail } from './IncidentDetail.tsx';

interface DashboardViewProps {
  incidents: IncidentRecord[];
  hospitals: HospitalFacility[];
  loading: boolean;
  selectedIncidentId: string | null;
  onSelectIncident: (id: string | null) => void;
  onOpenReport: () => void;
  onIncidentUpdated: (record: IncidentRecord) => void;
  onIncidentDeleted: (id: string) => void;
  onResetDemo: () => Promise<void>;
}

function statusTextColor(status: IncidentStatus): string {
  switch (status) {
    case 'Awaiting Verification':
      return 'text-amber-800';
    case 'Verified & Ready':
      return 'text-[#1E3A5F]';
    case 'Dispatch Coordinated':
      return 'text-emerald-800';
    case 'Closed':
      return 'text-slate-500';
    default:
      return 'text-[#991B1B]';
  }
}

export function DashboardView({
  incidents,
  hospitals,
  loading,
  selectedIncidentId,
  onSelectIncident,
  onOpenReport,
  onIncidentUpdated,
  onIncidentDeleted,
  onResetDemo,
}: DashboardViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | IncidentStatus>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [resetting, setResetting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const filteredIncidents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return incidents.filter((item) => {
      if (statusFilter !== 'ALL' && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.referenceCode.toLowerCase().includes(q) ||
        item.locationText.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.aiExtraction?.summaryTitle.toLowerCase().includes(q) ?? false)
      );
    });
  }, [incidents, statusFilter, searchQuery]);

  const activeIncident = useMemo(() => {
    if (!selectedIncidentId) return filteredIncidents[0] ?? null;
    return incidents.find((i) => i.id === selectedIncidentId) ?? filteredIncidents[0] ?? null;
  }, [incidents, filteredIncidents, selectedIncidentId]);

  const stats = useMemo(() => {
    const awaiting = incidents.filter(
      (i) => i.status === 'Reported' || i.status === 'Awaiting Verification'
    ).length;
    const coordinated = incidents.filter(
      (i) => i.status === 'Verified & Ready' || i.status === 'Dispatch Coordinated'
    ).length;
    const aiTimes = incidents
      .map((i) => i.aiExtraction?.processingTimeMs)
      .filter((t): t is number => typeof t === 'number' && t > 0);
    const avgAiMs =
      aiTimes.length > 0
        ? Math.round(aiTimes.reduce((sum, val) => sum + val, 0) / aiTimes.length)
        : null;
    return {
      total: incidents.length,
      awaiting,
      coordinated,
      avgAiMs,
    };
  }, [incidents]);

  useEffect(() => {
    if (!confirmReset) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setConfirmReset(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [confirmReset]);

  async function handleResetDemo() {
    setResetting(true);
    setConfirmReset(false);
    try {
      await onResetDemo();
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-5">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
            Responder Command Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Track submitted crash reports, verify AI-assisted handover summaries, and review
            transparent simulated hospital rankings.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={resetting}
            onClick={() => setConfirmReset(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50 disabled:opacity-60 transition-colors whitespace-nowrap"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resetting ? 'animate-spin' : ''}`} />
            Reset Demo Data
          </button>
          <button
            type="button"
            onClick={onOpenReport}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            New Incident
          </button>
        </div>
      </div>

      {/* Confirmation Modal Dialog for Destructive Demo Reset */}
      {confirmReset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1526]/60"
          onClick={() => setConfirmReset(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="reset-demo-modal-title"
            aria-describedby="reset-demo-modal-desc"
            className="w-full max-w-md bg-white border border-slate-200 rounded-md shadow-xl p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-[#B91C1C] shrink-0 mt-0.5" />
                <div>
                  <h2
                    id="reset-demo-modal-title"
                    className="text-base font-semibold text-[#0F1E36]"
                  >
                    Reset Demo Data?
                  </h2>
                  <p
                    id="reset-demo-modal-desc"
                    className="mt-1 text-xs text-slate-600 leading-relaxed"
                  >
                    This will overwrite all current incident records ({incidents.length}) in local
                    JSON storage—including any user-submitted reports—with the 2 default simulated
                    demo scenarios. Reference codes remain monotonic and will not be reused.
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Close confirmation dialog"
                onClick={() => setConfirmReset(false)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-md hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={resetting}
                onClick={() => void handleResetDemo()}
                className="px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] disabled:opacity-60"
              >
                {resetting ? 'Resetting...' : 'Overwrite with Demo Seed'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Real Computed KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 bg-white border border-slate-200 rounded-md divide-y lg:divide-y-0 lg:divide-x divide-slate-200">
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Persisted Incident Records</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F1E36]">
            {stats.total}
          </div>
          <div className="mt-1 text-xs text-slate-500">Stored in backend JSON database</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Pending Human Verification</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#991B1B]">
            {stats.awaiting}
          </div>
          <div className="mt-1 text-xs text-slate-500">Reported or awaiting review</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Verified / Coordinated</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#1E3A5F]">
            {stats.coordinated}
          </div>
          <div className="mt-1 text-xs text-slate-500">Reviewed by human responder</div>
        </div>
        <div className="p-5">
          <div className="text-xs font-medium text-slate-500">Avg. AI Extraction Time</div>
          <div className="mt-1.5 text-2xl font-semibold font-mono tabular-nums text-[#0F1E36]">
            {stats.avgAiMs !== null ? `${stats.avgAiMs} ms` : '—'}
          </div>
          <div className="mt-1 text-xs text-slate-500">
            {stats.avgAiMs !== null ? 'Measured across AI-analyzed records' : 'Run AI extraction to measure'}
          </div>
        </div>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-md"
          role="tablist"
          aria-label="Filter incidents by status"
        >
          <button
            type="button"
            role="tab"
            aria-selected={statusFilter === 'ALL'}
            onClick={() => setStatusFilter('ALL')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
              statusFilter === 'ALL'
                ? 'bg-white text-[#0F1E36] shadow-xs'
                : 'text-slate-600 hover:text-[#0F1E36]'
            }`}
          >
            All ({incidents.length})
          </button>
          {INCIDENT_STATUSES.map((st) => {
            const count = incidents.filter((i) => i.status === st).length;
            return (
              <button
                key={st}
                type="button"
                role="tab"
                aria-selected={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-[#0F1E36] shadow-xs'
                    : 'text-slate-600 hover:text-[#0F1E36]'
                }`}
              >
                {st} ({count})
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search ID, location, or summary..."
            aria-label="Search incidents"
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-[#1E3A5F]/20 focus:border-[#1E3A5F]"
          />
        </div>
      </div>

      {/* Incidents Queue Table */}
      <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {[1, 2, 3].map((row) => (
              <div key={row} className="h-10 bg-slate-100 rounded animate-pulse" />
            ))}
          </div>
        ) : filteredIncidents.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <p className="text-base font-semibold text-[#0F1E36]">No incidents match your filter</p>
            <p className="text-sm text-slate-600 max-w-md mx-auto">
              Submit a new crash report or reset the simulated demo records to inspect the full
              reporting-to-matching workflow.
            </p>
            <div className="pt-2">
              <button
                type="button"
                onClick={onOpenReport}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B]"
              >
                <Plus className="w-3.5 h-3.5" />
                Report First Incident
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile / Narrow Tablet stacked rows */}
            <div className="divide-y divide-slate-200 md:hidden">
              {filteredIncidents.map((inc) => {
                const isActive = activeIncident?.id === inc.id;
                const topMatch = inc.matchedFacilities[0];
                return (
                  <button
                    key={inc.id}
                    type="button"
                    onClick={() => onSelectIncident(inc.id)}
                    className={`w-full text-left p-4 space-y-2 transition-colors ${
                      isActive ? 'bg-[#F0F4F8]' : 'bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-[#0F1E36]">
                        {inc.referenceCode}
                        {inc.isSimulated ? ' · Simulated' : ''}
                      </span>
                      <span className={`text-xs font-semibold ${statusTextColor(inc.status)}`}>
                        {inc.status}
                      </span>
                    </div>
                    <div className="text-sm font-medium text-[#0F1E36] leading-snug break-words">
                      {inc.aiExtraction?.summaryTitle ?? inc.locationText}
                    </div>
                    <div className="text-xs text-slate-500 break-words">{inc.locationText}</div>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums text-slate-600 pt-0.5">
                      <span>{inc.victimCount} victim(s)</span>
                      <span>
                        {inc.extractionStatus === 'completed'
                          ? `AI: ${inc.aiExtraction?.processingTimeMs} ms`
                          : inc.extractionStatus === 'failed'
                            ? 'AI Failed'
                            : 'AI Pending'}
                      </span>
                      {topMatch && (
                        <span>
                          Top: {topMatch.hospitalCode} · {topMatch.totalScore.toFixed(1)}/100
                        </span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Tablet / Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-slate-600">
                  <tr>
                    <th className="py-2.5 px-4 whitespace-nowrap">Ref</th>
                    <th className="py-2.5 px-4">Location / Summary</th>
                    <th className="py-2.5 px-3 text-right whitespace-nowrap">Victims</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">AI Extraction</th>
                    <th className="py-2.5 px-3 whitespace-nowrap">Top Match (Sim)</th>
                    <th className="py-2.5 px-4 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 text-sm">
                  {filteredIncidents.map((inc) => {
                    const isActive = activeIncident?.id === inc.id;
                    const topMatch = inc.matchedFacilities[0];
                    return (
                      <tr
                        key={inc.id}
                        onClick={() => onSelectIncident(inc.id)}
                        className={`cursor-pointer transition-colors ${
                          isActive ? 'bg-[#F0F4F8]' : 'bg-white hover:bg-slate-50'
                        }`}
                      >
                        <td className="py-3 px-4 font-mono text-xs font-semibold text-[#0F1E36] whitespace-nowrap align-top">
                          {inc.referenceCode}
                          {inc.isSimulated && (
                            <div className="text-[11px] font-normal text-slate-500">Simulated</div>
                          )}
                        </td>
                        <td className="py-3 px-4 align-top">
                          <div className="font-medium text-[#0F1E36] leading-snug break-words">
                            {inc.aiExtraction?.summaryTitle ?? inc.locationText}
                          </div>
                          <div className="text-xs text-slate-500 break-words mt-0.5">
                            {inc.locationText}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0F1E36] whitespace-nowrap align-top">
                          {inc.victimCount}
                        </td>
                        <td className="py-3 px-3 text-xs align-top">
                          {inc.extractionStatus === 'completed' ? (
                            <span className="text-[#1E3A5F] font-medium">
                              Completed ({inc.aiExtraction?.processingTimeMs} ms)
                            </span>
                          ) : inc.extractionStatus === 'failed' ? (
                            <span className="text-[#991B1B] font-medium">Failed / Manual</span>
                          ) : (
                            <span className="text-slate-500">Pending AI Run</span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-xs whitespace-nowrap font-mono tabular-nums text-slate-700 align-top">
                          {topMatch ? (
                            <>
                              {topMatch.hospitalCode} · {topMatch.totalScore.toFixed(1)}/100
                            </>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold align-top">
                          <span className={statusTextColor(inc.status)}>{inc.status}</span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* Active Incident Inspection View */}
      {activeIncident && (
        <IncidentDetail
          incident={activeIncident}
          hospitals={hospitals}
          onUpdated={onIncidentUpdated}
          onDeleted={onIncidentDeleted}
        />
      )}
    </div>
  );
}
