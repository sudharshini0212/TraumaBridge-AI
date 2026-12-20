import { ShieldCheck } from 'lucide-react';

export function MethodologyView() {
  return (
    <div className="space-y-8 max-w-4xl">
      <div className="border-b border-slate-200 pb-5">
        <h1 className="text-2xl font-semibold tracking-tight text-[#0F1E36]">
          Methodology, Safety Boundaries &amp; Limitations
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Developed for the IIT Madras Road Safety Innovation Challenge &amp; Hackathon 2027 —
          Theme 3: Emergency Care that Saves Crash Victims.
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F1E36]">
          01. AI-Assisted Extraction Boundaries
        </h2>
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-3 text-sm text-slate-700 leading-relaxed">
          <div className="flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 mt-1 text-[#1E3A5F] shrink-0" />
            <p>
              Server-side Gemini calls (<code className="font-mono text-xs">gemini-helium</code> via
              the Interactions API) are strictly constrained to structured extraction of reported
              facts, identification of missing handover details, and concise summary drafting.
            </p>
          </div>
          <ul className="list-disc pl-6 space-y-1.5 text-slate-700">
            <li>Does not diagnose injuries or name medical conditions absent from the report.</li>
            <li>Does not make autonomous dispatch or clinical triage decisions.</li>
            <li>Separates explicitly reported facts from unknown and unconfirmed details.</li>
            <li>Requires human responder review and verification sign-off on every record.</li>
            <li>
              API keys remain exclusively on the Node.js server; client code communicates only
              through typed <code className="font-mono text-xs">/api/*</code> routes.
            </li>
          </ul>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F1E36]">
          02. Transparent Facility Matching Formula (100 Points Max)
        </h2>
        <div className="bg-white border border-slate-200 rounded-md overflow-hidden">
          <table className="w-full text-left border-collapse text-sm">
            <thead className="bg-[#F6F8FB] border-b border-slate-200 text-xs font-semibold text-slate-600">
              <tr>
                <th className="py-2.5 px-4">Criterion</th>
                <th className="py-2.5 px-4 text-right whitespace-nowrap">Weight</th>
                <th className="py-2.5 px-4">How It Is Calculated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-slate-700">
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F1E36] whitespace-nowrap">
                  Capability Match
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  50 pts
                </td>
                <td className="py-3 px-4">
                  Fraction of flagged capability categories (from checked warning signs and AI
                  extraction) supported by the facility.
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F1E36] whitespace-nowrap">
                  Simulated Availability
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  30 pts
                </td>
                <td className="py-3 px-4">
                  ER bays open vs victim count (10 pts), ICU beds open vs half victim count (10
                  pts), ready operating theatres (6 pts), and simulated blood bank reserve (4 pts).
                </td>
              </tr>
              <tr>
                <td className="py-3 px-4 font-semibold text-[#0F1E36] whitespace-nowrap">
                  Estimated Distance
                </td>
                <td className="py-3 px-4 text-right font-mono tabular-nums whitespace-nowrap">
                  20 pts
                </td>
                <td className="py-3 px-4">
                  Haversine straight-line distance multiplied by a 1.25× urban detour factor. Full
                  20 pts at ≤2 km, decaying linearly to 0 pts at ≥25 km (10 pts neutral if unpinned).
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-[#0F1E36]">
          03. Known Limitations &amp; Honesty Disclosure
        </h2>
        <div className="bg-white border border-slate-200 rounded-md p-5 space-y-2 text-sm text-slate-700 leading-relaxed">
          <ul className="list-disc pl-5 space-y-1.5">
            <li>
              <strong className="text-[#0F1E36]">Simulated facilities only:</strong> All eight
              hospitals, bed counts, operating theatre availability, and blood bank statuses are
              fictional placeholders. No real hospital partnerships or live EHR feeds exist.
            </li>
            <li>
              <strong className="text-[#0F1E36]">Approximate distance model:</strong> Travel times
              use a fixed urban speed estimate rather than live traffic routing or ambulance GPS
              telemetry.
            </li>
            <li>
              <strong className="text-[#0F1E36]">Persistence backend:</strong> Records are persisted
              via atomic writes to a local server-side JSON store (
              <code className="font-mono text-xs">data/incidents.json</code>) because cloud
              Firestore setup was declined. Multi-instance production deployments should connect a
              managed database with authentication and role-based access controls.
            </li>
            <li>
              <strong className="text-[#0F1E36]">Evaluation scope:</strong> Benchmark results reflect
              three simulated accident narratives and do not represent clinical trials or proven
              casualty-reduction outcomes.
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
