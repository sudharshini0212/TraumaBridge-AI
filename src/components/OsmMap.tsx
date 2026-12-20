import { useEffect, useRef } from 'react';
import L from 'leaflet';
import type {
  Coordinates,
  FacilityMatch,
  HospitalFacility,
  IncidentRecord,
} from '../shared/types.ts';

interface OsmMapProps {
  center?: Coordinates;
  zoom?: number;
  heightClass?: string;
  hospitals?: HospitalFacility[];
  incidents?: IncidentRecord[];
  activeIncident?: IncidentRecord | null;
  highlightedMatches?: FacilityMatch[];
  selectedHospitalId?: string | null;
  pickerCoordinates?: Coordinates | null;
  onPickCoordinates?: (coords: Coordinates) => void;
  onSelectHospital?: (hospitalId: string) => void;
  onSelectIncident?: (incidentId: string) => void;
}

const DEFAULT_CENTER: Coordinates = { lat: 13.012, lng: 80.228 };

function createHospitalIcon(code: string, isSelected: boolean, isTopMatch: boolean) {
  const bg = isSelected ? '#B91C1C' : isTopMatch ? '#1E3A5F' : '#0F1E36';
  const border = isSelected ? '#FEE2E2' : '#FFFFFF';
  return L.divIcon({
    className: 'tb-marker-hospital',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:6px;background:${bg};color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:600;border:2px solid ${border};box-shadow:0 2px 6px rgba(15,30,54,0.28);">${escapeHtml(
      code.replace('SIM-', '')
    )}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

function createIncidentIcon(label: string) {
  return L.divIcon({
    className: 'tb-marker-incident',
    html: `<div style="display:flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:9999px;background:#B91C1C;color:#ffffff;font-family:'JetBrains Mono',monospace;font-size:10px;font-weight:700;border:2.5px solid #FFFFFF;box-shadow:0 2px 8px rgba(185,28,28,0.45);">${escapeHtml(
      label
    )}</div>`,
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -15],
  });
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function OsmMap({
  center = DEFAULT_CENTER,
  zoom = 12,
  heightClass = 'h-80',
  hospitals = [],
  incidents = [],
  activeIncident = null,
  highlightedMatches = [],
  selectedHospitalId = null,
  pickerCoordinates = null,
  onPickCoordinates,
  onSelectHospital,
  onSelectIncident,
}: OsmMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);
  const pickerCallbackRef = useRef(onPickCoordinates);
  const hospitalCallbackRef = useRef(onSelectHospital);
  const incidentCallbackRef = useRef(onSelectIncident);

  pickerCallbackRef.current = onPickCoordinates;
  hospitalCallbackRef.current = onSelectHospital;
  incidentCallbackRef.current = onSelectIncident;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: [center.lat, center.lng],
      zoom,
      scrollWheelZoom: false,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);

    const group = L.layerGroup().addTo(map);
    mapRef.current = map;
    layerGroupRef.current = group;

    map.on('click', (event: L.LeafletMouseEvent) => {
      if (pickerCallbackRef.current) {
        pickerCallbackRef.current({
          lat: Math.round(event.latlng.lat * 10000) / 10000,
          lng: Math.round(event.latlng.lng * 10000) / 10000,
        });
      }
    });

    return () => {
      map.off();
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Re-render markers & route lines when data changes
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    const boundsPoints: L.LatLngExpression[] = [];

    const topMatchIds = new Set(highlightedMatches.slice(0, 3).map((m) => m.hospitalId));

    // Render route lines from active incident to top 3 matched simulated hospitals
    // plus the currently selected facility even if ranked below #3
    if (activeIncident?.coordinates && highlightedMatches.length > 0) {
      const origin: L.LatLngExpression = [
        activeIncident.coordinates.lat,
        activeIncident.coordinates.lng,
      ];
      const linesToDraw = highlightedMatches.slice(0, 3).map((match, idx) => ({ match, idx }));
      if (
        selectedHospitalId &&
        !linesToDraw.some((entry) => entry.match.hospitalId === selectedHospitalId)
      ) {
        const selectedIdx = highlightedMatches.findIndex(
          (m) => m.hospitalId === selectedHospitalId
        );
        if (selectedIdx >= 0) {
          linesToDraw.push({ match: highlightedMatches[selectedIdx], idx: selectedIdx });
        }
      }
      linesToDraw.forEach(({ match, idx }) => {
        const dest: L.LatLngExpression = [match.coordinates.lat, match.coordinates.lng];
        const isSelected = match.hospitalId === selectedHospitalId;
        const line = L.polyline([origin, dest], {
          color: isSelected ? '#B91C1C' : idx === 0 ? '#1E3A5F' : '#64748B',
          weight: isSelected ? 3.5 : idx === 0 ? 2.5 : 1.5,
          opacity: isSelected ? 0.9 : 0.65,
          dashArray: isSelected ? undefined : '6 6',
        });
        line.bindTooltip(
          `${escapeHtml(match.hospitalCode)} (#${idx + 1}) · ~${match.estimatedRoadKm} km est. (${match.estimatedMinutes} min sim)`,
          { sticky: true }
        );
        line.addTo(group);
        boundsPoints.push(dest);
      });
    }

    // Render simulated hospital markers
    for (const h of hospitals) {
      const isSelected = h.id === selectedHospitalId;
      const isTopMatch = topMatchIds.has(h.id);
      const marker = L.marker([h.coordinates.lat, h.coordinates.lng], {
        icon: createHospitalIcon(h.code, isSelected, isTopMatch),
      });

      const matchObj = highlightedMatches.find((m) => m.hospitalId === h.id);
      const popupHtml = `
        <div style="min-width:210px;font-family:'Public Sans',sans-serif;color:#0F1E36;">
          <div style="font-size:11px;font-weight:600;color:#64748B;margin-bottom:2px;">SIMULATED FACILITY · ${escapeHtml(h.traumaLevel)}</div>
          <div style="font-size:13px;font-weight:600;line-height:1.3;margin-bottom:6px;">${escapeHtml(h.name)}</div>
          <div style="font-size:12px;color:#334155;line-height:1.5;">
            ER Bays (sim): <strong>${h.simulatedAvailability.erBaysAvailable}/${h.simulatedAvailability.erBaysTotal}</strong><br/>
            ICU Beds (sim): <strong>${h.simulatedAvailability.icuBedsAvailable}/${h.simulatedAvailability.icuBedsTotal}</strong><br/>
            Blood Bank: <strong>${escapeHtml(h.simulatedAvailability.bloodBankStatus)}</strong>
            ${matchObj ? `<br/>Match Score: <strong>${matchObj.totalScore}/100</strong> (~${matchObj.estimatedRoadKm} km est.)` : ''}
          </div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        if (hospitalCallbackRef.current) {
          hospitalCallbackRef.current(h.id);
        }
      });
      marker.addTo(group);
      boundsPoints.push([h.coordinates.lat, h.coordinates.lng]);
    }

    // Render incidents list markers (excluding activeIncident if drawn separately)
    for (const inc of incidents) {
      if (!inc.coordinates) continue;
      if (activeIncident && inc.id === activeIncident.id) continue;
      const marker = L.marker([inc.coordinates.lat, inc.coordinates.lng], {
        icon: createIncidentIcon('!'),
      });
      const popupHtml = `
        <div style="min-width:190px;font-family:'Public Sans',sans-serif;color:#0F1E36;">
          <div style="font-size:11px;font-weight:600;color:#991B1B;margin-bottom:2px;">${escapeHtml(inc.referenceCode)}${inc.isSimulated ? ' · SIMULATED' : ''}</div>
          <div style="font-size:13px;font-weight:600;line-height:1.3;margin-bottom:4px;">${escapeHtml(inc.locationText)}</div>
          <div style="font-size:12px;color:#334155;">${inc.victimCount} victim(s) · ${escapeHtml(inc.status)}</div>
        </div>
      `;
      marker.bindPopup(popupHtml);
      marker.on('click', () => {
        if (incidentCallbackRef.current) {
          incidentCallbackRef.current(inc.id);
        }
      });
      marker.addTo(group);
      boundsPoints.push([inc.coordinates.lat, inc.coordinates.lng]);
    }

    // Render active incident marker
    if (activeIncident?.coordinates) {
      const marker = L.marker(
        [activeIncident.coordinates.lat, activeIncident.coordinates.lng],
        {
          icon: createIncidentIcon('INC'),
          zIndexOffset: 500,
        }
      );
      marker.bindPopup(
        `<div style="min-width:190px;font-family:'Public Sans',sans-serif;color:#0F1E36;">
          <div style="font-size:11px;font-weight:600;color:#991B1B;margin-bottom:2px;">${escapeHtml(activeIncident.referenceCode)} · INCIDENT${activeIncident.isSimulated ? ' · SIMULATED' : ''}</div>
          <div style="font-size:13px;font-weight:600;line-height:1.3;">${escapeHtml(activeIncident.locationText)}</div>
        </div>`
      );
      marker.addTo(group);
      boundsPoints.push([activeIncident.coordinates.lat, activeIncident.coordinates.lng]);
    }

    // Render coordinate picker pin
    if (pickerCoordinates) {
      const marker = L.marker([pickerCoordinates.lat, pickerCoordinates.lng], {
        icon: createIncidentIcon('PIN'),
        zIndexOffset: 600,
      });
      marker.bindTooltip('Pinned Incident Location', { permanent: false });
      marker.addTo(group);
      boundsPoints.push([pickerCoordinates.lat, pickerCoordinates.lng]);
    }

    if (activeIncident?.coordinates && boundsPoints.length >= 2) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13 });
    } else if (pickerCoordinates && !activeIncident) {
      map.setView([pickerCoordinates.lat, pickerCoordinates.lng], Math.max(map.getZoom(), 12), {
        animate: true,
      });
    } else if (boundsPoints.length >= 2 && !activeIncident && !pickerCoordinates) {
      const bounds = L.latLngBounds(boundsPoints);
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 13 });
    }

    const resizeTimer = window.setTimeout(() => {
      map.invalidateSize();
    }, 80);

    return () => {
      window.clearTimeout(resizeTimer);
    };
  }, [hospitals, incidents, activeIncident, highlightedMatches, selectedHospitalId, pickerCoordinates]);

  return (
    <div className="relative overflow-hidden border border-slate-200 rounded-md bg-slate-100">
      <div
        ref={containerRef}
        className={`w-full ${heightClass}`}
        aria-label="OpenStreetMap interactive view"
      />
      {onPickCoordinates && (
        <div className="pointer-events-none absolute top-2.5 right-2.5 z-[400] bg-white/95 border border-slate-200 px-2.5 py-1 rounded text-xs font-medium text-[#0F1E36]">
          Click map to pin incident coordinates
        </div>
      )}
    </div>
  );
}
