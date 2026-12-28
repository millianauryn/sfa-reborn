import { useQuery } from '@tanstack/react-query';
import PageHeader from '../components/PageHeader';
import { ErrorBanner } from '../components/Feedback';
import { api } from '../api';
import { Map as MapView, MapMarker, MarkerContent, MarkerPopup, MarkerLabel, MapControls } from '../components/ui/map';
import { LIGHT_POI_STYLE } from '../lib/basemap';

interface OutletRow { id: number; name: string; city: string | null; latitude: number | null; longitude: number | null }
interface OutletsResponse { outlets: OutletRow[] }
interface CoverageResponse {
  neverVisited: Array<{ id: number; routed: boolean }>;
  unrouted: Array<{ id: number }>;
  totalOutlets: number; visitedOutlets: number;
}

export default function CoverageMapPage() {
  const { data: outletsData, isError, refetch } = useQuery<OutletsResponse>({
    queryKey: ['outlets'],
    queryFn: () => api.get('/api/outlets'),
    staleTime: 300_000,
  });
  const { data: coverage } = useQuery<CoverageResponse>({
    queryKey: ['coverage-analysis'],
    queryFn: () => api.get('/api/reports/coverage?days=30'),
  });

  const neverIds = new Set((coverage?.neverVisited ?? []).map((o) => o.id));
  const unroutedIds = new Set((coverage?.unrouted ?? []).map((o) => o.id));
  const outlets = (outletsData?.outlets ?? []).filter((o) => o.latitude != null && o.longitude != null);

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
          {outlets.map((o) => (
            <MapMarker key={o.id} longitude={o.longitude!} latitude={o.latitude!}>
              <MarkerContent>
                <div style={{ width: 22, height: 22, borderRadius: 9999, backgroundColor: colorOf(o.id), border: '2px solid white', boxShadow: '0 1px 4px rgba(17,24,39,.4)' }} />
              </MarkerContent>
              <MarkerLabel position="bottom">{o.name}</MarkerLabel>
              <MarkerPopup closeButton>
                <div style={{ fontFamily: 'Inter, sans-serif' }}>
                  <strong>{o.name}</strong><br />
                  <span style={{ color: '#475569' }}>{o.city ?? '-'}</span><br />
                  <span style={{ color: colorOf(o.id), fontWeight: 600 }}>{labelOf(o.id)}</span>
                </div>
              </MarkerPopup>
            </MapMarker>
          ))}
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
