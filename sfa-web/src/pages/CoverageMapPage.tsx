import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { Map as MapView, MapControls, MapPopup, useMap } from '../components/ui/map';
import { LIGHT_POI_STYLE } from '../lib/basemap';

interface OutletRow { id: number; name: string; city: string | null; latitude: number | null; longitude: number | null }
interface OutletsResponse { outlets: OutletRow[] }
interface CoverageResponse {
  neverVisited: Array<{ id: number; routed: boolean }>;
  unrouted: Array<{ id: number }>;
  totalOutlets: number; visitedOutlets: number;
}

interface CoveragePoint extends OutletRow { latitude: number; longitude: number; color: string }

// All outlet dots in ONE WebGL circle layer instead of one DOM marker (+label
// +popup) per outlet: 6k+ outlets stay smooth and cost no extra DOM/network.
function CoverageLayer({ points, onSelect }: { points: CoveragePoint[]; onSelect: (p: CoveragePoint) => void }) {
  const { map, isLoaded } = useMap();
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;
  const byIdRef = useRef<Map<number, CoveragePoint>>(new Map());
  byIdRef.current = new Map(points.map((p) => [p.id, p]));

  useEffect(() => {
    if (!map || !isLoaded) return;
    if (!map.getSource('coverage-src')) {
      map.addSource('coverage-src', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    }
    if (!map.getLayer('coverage-pts')) {
      map.addLayer({
        id: 'coverage-pts',
        type: 'circle',
        source: 'coverage-src',
        paint: {
          'circle-radius': 6,
          'circle-color': ['get', 'color'],
          'circle-stroke-width': 1.5,
          'circle-stroke-color': '#ffffff',
        },
      });
    }
    const src = map.getSource('coverage-src') as any;
    src?.setData({
      type: 'FeatureCollection',
      features: points.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.longitude, p.latitude] },
        properties: { id: p.id, color: p.color },
      })),
    });
    const onClick = (e: any) => {
      const f = e?.features?.[0];
      const id = Number(f?.properties?.id);
      const point = byIdRef.current.get(id);
      if (point) selectRef.current(point);
    };
    map.on('click', 'coverage-pts', onClick);
    return () => { map.off('click', 'coverage-pts', onClick); };
  }, [map, isLoaded, points]);

  useEffect(() => () => {
    if (!map) return;
    try {
      if (map.getLayer('coverage-pts')) map.removeLayer('coverage-pts');
      if (map.getSource('coverage-src')) map.removeSource('coverage-src');
    } catch { /* style may be mid-reload */ }
  }, [map]);

  return null;
}

export default function CoverageMapPage() {
  const [selected, setSelected] = useState<CoveragePoint | null>(null);
  const { data: outletsData, isError, refetch } = useQuery<OutletsResponse>({
    queryKey: ['outlets-points'],
    queryFn: () => api.get('/api/outlets?fields=points'),
    staleTime: 300_000,
  });
  const { data: coverage } = useQuery<CoverageResponse>({
    queryKey: ['coverage-analysis'],
    queryFn: () => api.get('/api/reports/coverage?days=30'),
  });

  const neverIds = new Set((coverage?.neverVisited ?? []).map((o) => o.id));
  const unroutedIds = new Set((coverage?.unrouted ?? []).map((o) => o.id));
  const colorOf = (id: number) => {
    if (unroutedIds.has(id)) return '#D97706';
    if (neverIds.has(id)) return '#DC2626';
    return '#16A34A';
  };
  const labelOf = (id: number) => {
    if (unroutedIds.has(id)) return 'Belum masuk rute';
    if (neverIds.has(id)) return 'Tidak dikunjungi 30 hari';
    return 'Dikunjungi 30 hari';
  };
  const points: CoveragePoint[] = (outletsData?.outlets ?? [])
    .filter((o): o is CoveragePoint =>
      o.latitude != null && o.longitude != null && Math.abs(o.latitude) > 0.0001 && Math.abs(o.longitude) > 0.0001)
    .map((o) => ({ ...o, color: colorOf(o.id) } as CoveragePoint));

  return (
    <main className="flex-1 p-4 xl:p-5 flex flex-col gap-4">
      <PageHeader
        title="Peta Coverage Outlet"
        description="Status kunjungan 30 hari terakhir per outlet: hijau dikunjungi, merah tidak, oranye belum dirute"
      />
      {isError && <ErrorBanner message="Gagal memuat outlet." onRetry={() => refetch()} />}

      <section aria-label="Peta Coverage" className="relative bg-pure-white border border-light-outline-variant rounded-md overflow-hidden" style={{ height: '68vh' }}>
        <MapView
          center={[114.5944, -3.3186]}
          zoom={11}
          minZoom={3}
          maxZoom={18}
          theme="light"
          styles={{ light: LIGHT_POI_STYLE }}
          className="absolute inset-0"
          scrollZoom
        >
          <MapControls position="bottom-right" showZoom showCompass showLocate showFullscreen />
          <CoverageLayer points={points} onSelect={setSelected} />
          {selected && (
            <MapPopup longitude={selected.longitude} latitude={selected.latitude} onClose={() => setSelected(null)}>
              <div style={{ fontFamily: 'Inter, sans-serif' }}>
                <strong>{selected.name}</strong><br />
                <span style={{ color: '#475569' }}>{selected.city ?? '-'}</span><br />
                <span style={{ color: selected.color, fontWeight: 600 }}>{labelOf(selected.id)}</span>
              </div>
            </MapPopup>
          )}
        </MapView>
        <div className="absolute top-3 left-3 z-10 flex flex-wrap gap-2" aria-label="Legenda coverage">
          {[
            ['#16A34A', `Dikunjungi (${coverage?.visitedOutlets ?? 0})`],
            ['#DC2626', `Tidak 30 hari (${coverage?.neverVisited.length ?? 0})`],
            ['#D97706', `Belum dirute (${coverage?.unrouted.length ?? 0})`],
          ].map(([color, label]) => (
            <span key={label} className="inline-flex items-center gap-1.5 rounded-full bg-pure-white border border-light-outline-variant px-2.5 py-1 font-label text-label-sm text-light-on-surface">
              <span style={{ width: 10, height: 10, borderRadius: 9999, backgroundColor: color }} />
              {label}
            </span>
          ))}
        </div>
      </section>
    </main>
  );
}
