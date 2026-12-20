import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BookOpen,
  FilePlus2,
  FlaskConical,
  LayoutDashboard,
  Map as MapIcon,
  Menu,
  X,
} from 'lucide-react';
import {
  fetchHealth,
  fetchHospitals,
  fetchIncidents,
  fetchScenarios,
  reseedDemoIncidents,
} from './lib/api.ts';
import type {
  DemoScenario,
  HospitalFacility,
  IncidentRecord,
} from './shared/types.ts';
import { DashboardView } from './components/DashboardView.tsx';
import { ReportIncidentForm } from './components/ReportIncidentForm.tsx';
import { FacilitiesMapView } from './components/FacilitiesMapView.tsx';
import { EvaluationLabView } from './components/EvaluationLabView.tsx';
import { MethodologyView } from './components/MethodologyView.tsx';

type ActiveTab = 'dashboard' | 'report' | 'map' | 'evaluate' | 'methodology';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  breadcrumb: string;
  icon: typeof LayoutDashboard;
}> = [
  { id: 'dashboard', label: 'Dashboard', breadcrumb: 'Responder Dashboard', icon: LayoutDashboard },
  { id: 'report', label: 'Report Incident', breadcrumb: 'Incident Intake', icon: FilePlus2 },
  { id: 'map', label: 'Map & Facilities', breadcrumb: 'Simulated Network', icon: MapIcon },
  { id: 'evaluate', label: 'Evaluation Lab', breadcrumb: 'Scenario Benchmarks', icon: FlaskConical },
  { id: 'methodology', label: 'Methodology', breadcrumb: 'Safety & Scoring', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const [incidents, setIncidents] = useState<IncidentRecord[]>([]);
  const [hospitals, setHospitals] = useState<HospitalFacility[]>([]);
  const [hospitalDisclaimer, setHospitalDisclaimer] = useState('');
  const [scenarios, setScenarios] = useState<DemoScenario[]>([]);
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);
  const [selectedIncidentId, setSelectedIncidentId] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const [healthRes, hospitalsRes, scenariosRes, incidentsRes] = await Promise.all([
        fetchHealth(),
        fetchHospitals(),
        fetchScenarios(),
        fetchIncidents(),
      ]);
      setGeminiConfigured(healthRes.geminiConfigured);
      setHospitals(hospitalsRes.hospitals);
      setHospitalDisclaimer(hospitalsRes.disclaimer);
      setScenarios(scenariosRes.scenarios);
      setIncidents(incidentsRes);
      setSelectedIncidentId((prev) => prev ?? incidentsRes[0]?.id ?? null);
    } catch (err) {
      setLoadError(
        err instanceof Error
          ? err.message
          : 'Unable to load workspace data from the backend server.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  function handleSelectTab(tab: ActiveTab) {
    setActiveTab(tab);
    setMobileNavOpen(false);
  }

  function handleIncidentCreated(record: IncidentRecord) {
    setIncidents((prev) => [record, ...prev]);
    setSelectedIncidentId(record.id);
    setActiveTab('dashboard');
  }

  function handleIncidentUpdated(updated: IncidentRecord) {
    setIncidents((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
  }

  function handleIncidentDeleted(id: string) {
    setIncidents((prev) => {
      const remaining = prev.filter((item) => item.id !== id);
      if (selectedIncidentId === id) {
        setSelectedIncidentId(remaining[0]?.id ?? null);
      }
      return remaining;
    });
  }

  async function handleResetDemo() {
    try {
      const seeded = await reseedDemoIncidents();
      setIncidents(seeded);
      setSelectedIncidentId(seeded[0]?.id ?? null);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : 'Failed to reset simulated demo records.');
    }
  }

  function handleSelectIncidentFromMap(incidentId: string) {
    setSelectedIncidentId(incidentId);
    setActiveTab('dashboard');
  }

  const currentNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  return (
    <div className="min-h-screen flex bg-[#F6F8FB] text-[#0F1E36]">
      {/* Mobile Sidebar Backdrop */}
      {mobileNavOpen && (
        <div
          className="fixed inset-0 z-40 bg-[#0A1526]/60 lg:hidden"
          onClick={() => setMobileNavOpen(false)}
          aria-hidden="true"
        />
      )}

      {/* Navy Left Sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-[#0F1E36] text-slate-100 flex flex-col transition-transform duration-200 lg:static lg:translate-x-0 lg:shrink-0 ${
          mobileNavOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded bg-[#B91C1C] flex items-center justify-center shrink-0">
              <Activity className="w-4 h-4 text-white" />
            </div>
            <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
              TraumaBridge AI
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMobileNavOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-300 hover:text-white rounded"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 p-3 space-y-1" aria-label="Primary navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-md text-sm font-medium transition-colors whitespace-nowrap text-left ${
                  isActive
                    ? 'bg-white/12 text-white'
                    : 'text-slate-300 hover:bg-white/6 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-white/10 text-xs text-slate-400 space-y-1.5 leading-relaxed">
          <div className="font-medium text-slate-200">IIT Madras Hackathon 2027</div>
          <div>Theme 3: Emergency Care</div>
          <div className="text-[11px] text-slate-400 pt-1">
            Hospital capacity and distance estimates are simulated for demonstration. Human
            verification is required.
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Clean Single-Row Top Bar */}
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-[#0F1E36] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 whitespace-nowrap">
              <span className="text-slate-500 hidden sm:inline">TraumaBridge AI</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-[#0F1E36] truncate">
                {currentNav.breadcrumb}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => handleSelectTab('report')}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-md hover:bg-[#991B1B] transition-colors whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#B91C1C]"
          >
            Report Incident
          </button>
        </header>

        {/* Scrollable Content Viewport */}
        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1380px] w-full mx-auto">
          {loadError && (
            <div
              role="alert"
              className="mb-6 p-4 rounded-md bg-red-50 border border-red-200 text-sm text-red-950 flex flex-wrap items-center justify-between gap-3"
            >
              <span>{loadError}</span>
              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                className="px-3 py-1.5 text-xs font-medium bg-white border border-red-300 rounded text-[#991B1B] hover:bg-red-50"
              >
                Retry Connection
              </button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardView
              incidents={incidents}
              hospitals={hospitals}
              loading={loading}
              selectedIncidentId={selectedIncidentId}
              onSelectIncident={setSelectedIncidentId}
              onOpenReport={() => handleSelectTab('report')}
              onIncidentUpdated={handleIncidentUpdated}
              onIncidentDeleted={handleIncidentDeleted}
              onResetDemo={handleResetDemo}
            />
          )}

          {activeTab === 'report' && (
            <ReportIncidentForm
              hospitals={hospitals}
              scenarios={scenarios}
              geminiConfigured={geminiConfigured}
              onIncidentCreated={handleIncidentCreated}
            />
          )}

          {activeTab === 'map' && (
            <FacilitiesMapView
              hospitals={hospitals}
              disclaimer={hospitalDisclaimer}
              incidents={incidents}
              onSelectIncident={handleSelectIncidentFromMap}
            />
          )}

          {activeTab === 'evaluate' && (
            <EvaluationLabView scenarios={scenarios} geminiConfigured={geminiConfigured} />
          )}

          {activeTab === 'methodology' && <MethodologyView />}
        </main>
      </div>
    </div>
  );
}
