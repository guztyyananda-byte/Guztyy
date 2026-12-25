import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  useMap,
} from '@vis.gl/react-google-maps';
import {
  Check,
  Compass,
  Copy,
  Crosshair,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Radar,
  RefreshCw,
  ShieldCheck,
  Square,
  Users,
} from 'lucide-react';
import { useLanguage } from '../contexts/LanguageContext';
import { authFetch } from '../lib/firebase';
import type { UserProfile } from '../types/chat';
import {
  buildGoogleMapsExternalUrl,
  formatDistanceId,
  formatRelativeLocationTime,
  haversineDistanceKm,
  isValidLatLng,
  type SharedLocationDTO,
} from '../utils/locationShorts';
import { Avatar } from './Avatar';

interface LocationViewProps {
  user: UserProfile;
  onlineUserIds: number[];
  isDark?: boolean;
}

const MAPS_API_KEY = String(import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '').trim();
const DEFAULT_CENTER = { lat: -6.2088, lng: 106.8456 }; // Jakarta center fallback

function MapCameraController({
  target,
}: {
  target: { lat: number; lng: number; zoom?: number; nonce: number } | null;
}) {
  const map = useMap();
  const lastNonceRef = useRef(0);

  useEffect(() => {
    if (!map || !target || target.nonce === lastNonceRef.current) return;
    lastNonceRef.current = target.nonce;
    map.panTo({ lat: target.lat, lng: target.lng });
    if (typeof target.zoom === 'number') {
      map.setZoom(target.zoom);
    }
  }, [map, target]);

  return null;
}

export function LocationView({ user, onlineUserIds, isDark = false }: LocationViewProps) {
  const { t } = useLanguage();
  const [locations, setLocations] = useState<SharedLocationDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null);
  const [sharingBusy, setSharingBusy] = useState(false);
  const [liveWatching, setLiveWatching] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [noteInput, setNoteInput] = useState('');
  const [labelInput, setLabelInput] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cameraTarget, setCameraTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
    nonce: number;
  } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const onlineSet = useMemo(() => new Set(onlineUserIds), [onlineUserIds]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  const fetchLocations = useCallback(async (withRadar = false) => {
    if (withRadar) setScanning(true);
    try {
      const res = await authFetch('/api/locations');
      if (res.ok) {
        const data = (await res.json()) as { locations?: SharedLocationDTO[] };
        const list = (data.locations ?? []).map((item) => ({
          ...item,
          isOnline: item.isMe || onlineSet.has(item.userId),
        }));
        setLocations(list);
        const me = list.find((l) => l.isMe);
        if (me) {
          setNoteInput((prev) => (prev ? prev : me.note));
          setLabelInput((prev) => (prev ? prev : me.label));
        }
      }
    } catch {
      setErrorMsg('Gagal memuat daftar lokasi.');
    } finally {
      setLoading(false);
      if (withRadar) {
        window.setTimeout(() => setScanning(false), 1400);
      }
    }
  }, [onlineSet]);

  useEffect(() => {
    void fetchLocations(true);
    const interval = window.setInterval(() => {
      void fetchLocations(false);
    }, 15000);
    return () => window.clearInterval(interval);
  }, [fetchLocations]);

  const myLocation = useMemo(() => locations.find((l) => l.isMe) ?? null, [locations]);
  const otherLocations = useMemo(() => locations.filter((l) => !l.isMe), [locations]);
  const selectedLocation = useMemo(
    () => locations.find((l) => l.userId === selectedUserId) ?? null,
    [locations, selectedUserId],
  );

  const focusLocation = useCallback((loc: SharedLocationDTO) => {
    setSelectedUserId(loc.userId);
    setCameraTarget({ lat: loc.lat, lng: loc.lng, zoom: 15, nonce: Date.now() });
  }, []);

  const saveMyLocation = useCallback(
    async (lat: number, lng: number, accuracy: number | null, customLabel?: string) => {
      if (!isValidLatLng(lat, lng)) {
        setErrorMsg('Koordinat lokasi tidak valid.');
        return;
      }
      setSharingBusy(true);
      setErrorMsg(null);
      try {
        const res = await authFetch('/api/locations/me', {
          method: 'PUT',
          body: JSON.stringify({
            lat,
            lng,
            accuracy,
            label: (customLabel ?? labelInput).trim() || 'Lokasi GPS Saat Ini',
            note: noteInput.trim(),
          }),
        });
        if (!res.ok) {
          const err = (await res.json().catch(() => ({}))) as { error?: string };
          setErrorMsg(err.error || 'Gagal menyimpan lokasi.');
          return;
        }
        const data = (await res.json()) as { location: SharedLocationDTO };
        setLocations((prev) => {
          const rest = prev.filter((x) => x.userId !== user.id);
          return [{ ...data.location, isMe: true, isOnline: true }, ...rest];
        });
        setSelectedUserId(user.id);
        setCameraTarget({ lat, lng, zoom: 15, nonce: Date.now() });
        notify('Lokasi Anda kini dibagikan.');
      } catch {
        setErrorMsg('Tidak dapat terhubung ke server.');
      } finally {
        setSharingBusy(false);
      }
    },
    [labelInput, noteInput, notify, user.id],
  );

  const handleCheckAndShareMyLocation = () => {
    if (!navigator.geolocation) {
      setErrorMsg('Browser ini tidak mendukung GPS. Klik titik di peta untuk memilih lokasi manual.');
      return;
    }
    setSharingBusy(true);
    setScanning(true);
    setErrorMsg(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void saveMyLocation(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy ?? null,
          labelInput.trim() || 'Lokasi GPS Saat Ini',
        );
        window.setTimeout(() => setScanning(false), 1200);
      },
      (geoErr) => {
        setSharingBusy(false);
        setScanning(false);
        if (geoErr.code === 1) {
          setErrorMsg('Izin lokasi ditolak browser. Aktifkan izin lokasi atau klik langsung titik pada peta.');
        } else {
          setErrorMsg('Sinyal GPS belum ditemukan. Anda juga bisa klik langsung titik pada peta.');
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 10000 },
    );
  };

  const handleToggleLiveWatch = () => {
    if (liveWatching) {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
        watchIdRef.current = null;
      }
      setLiveWatching(false);
      notify('Pembaruan GPS otomatis dihentikan.');
      return;
    }
    if (!navigator.geolocation) {
      setErrorMsg('Browser tidak mendukung pelacakan GPS live.');
      return;
    }
    setLiveWatching(true);
    setErrorMsg(null);
    notify('Pelacakan GPS live aktif.');
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        void saveMyLocation(
          pos.coords.latitude,
          pos.coords.longitude,
          pos.coords.accuracy ?? null,
          labelInput.trim() || 'Lokasi Live GPS',
        );
      },
      () => {
        setLiveWatching(false);
        setErrorMsg('Tidak dapat membaca pembaruan GPS live.');
      },
      { enableHighAccuracy: true, maximumAge: 15000, timeout: 15000 },
    );
  };

  const handleStopSharing = async () => {
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    setLiveWatching(false);
    setSharingBusy(true);
    try {
      const res = await authFetch('/api/locations/me', { method: 'DELETE' });
      if (res.ok) {
        setLocations((prev) => prev.filter((l) => !l.isMe));
        if (selectedUserId === user.id) setSelectedUserId(null);
        notify('Berbagi lokasi dihentikan.');
      }
    } finally {
      setSharingBusy(false);
    }
  };

  const handleCopyCoords = async (loc: SharedLocationDTO) => {
    const txt = `${loc.lat.toFixed(6)}, ${loc.lng.toFixed(6)}`;
    await navigator.clipboard.writeText(txt).catch(() => undefined);
    notify(`Koordinat disalin: ${txt}`);
  };

  const mapCenter = myLocation
    ? { lat: myLocation.lat, lng: myLocation.lng }
    : otherLocations[0]
      ? { lat: otherLocations[0].lat, lng: otherLocations[0].lng }
      : DEFAULT_CENTER;

  return (
    <div className="flex h-full w-full flex-col bg-[#F2F2F7] dark:bg-[#000000] overflow-hidden">
      {/* Frosted Header */}
      <header className="ios-glass sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 px-4 sm:px-6 pt-3 pb-3 shrink-0">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[#000000] dark:text-white leading-none">
              {t('location.title')}
            </h1>
            <span className="inline-flex items-center gap-1 rounded-full ios-accent-soft px-2.5 py-0.5 text-[11px] font-semibold ios-accent-text">
              <span className={`h-1.5 w-1.5 rounded-full ios-accent-bg ${scanning ? 'animate-ping' : ''}`} />
              {locations.length} Aktif
            </span>
          </div>
          <p className="mt-1 text-[12px] text-[#8E8E93]">
            {t('location.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2">
          {toast && (
            <span className="hidden sm:inline-flex items-center gap-1.5 rounded-full ios-accent-bg px-3 py-1 text-[12px] font-medium text-white animate-ios-context-pop">
              <Check className="h-3.5 w-3.5" /> {toast}
            </span>
          )}
          <button
            type="button"
            onClick={() => void fetchLocations(true)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white dark:bg-[#1C1C1E] border border-black/8 dark:border-white/10 px-3.5 text-[13px] font-medium ios-accent-text hover:opacity-85 cursor-pointer"
          >
            <Radar className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t('location.scanRadar')}</span>
          </button>
          <button
            type="button"
            onClick={handleCheckAndShareMyLocation}
            disabled={sharingBusy}
            className="inline-flex h-9 items-center gap-1.5 rounded-full ios-accent-bg px-4 text-[13px] font-semibold text-white hover:opacity-90 disabled:opacity-55 cursor-pointer"
          >
            {sharingBusy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Crosshair className="h-4 w-4" />
            )}
            <span>{myLocation ? t('location.updateGps') : t('location.checkMyLocation')}</span>
          </button>
        </div>
      </header>

      <div className="flex flex-1 min-h-0 flex-col lg:flex-row overflow-hidden">
        {/* Interactive Google Maps Container */}
        <div className="relative h-[46vh] lg:h-full lg:flex-1 min-h-[290px] w-full overflow-hidden bg-[#E5EAF2] dark:bg-[#0B0F17]">
          {MAPS_API_KEY ? (
            <APIProvider apiKey={MAPS_API_KEY} language="id" region="ID">
              <GoogleMap
                mapId="DEMO_MAP_ID"
                internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio', 'gmp_git_agentskills_v1']}
                defaultCenter={mapCenter}
                defaultZoom={myLocation || otherLocations.length > 0 ? 13 : 11}
                colorScheme={isDark ? 'DARK' : 'LIGHT'}
                gestureHandling="greedy"
                disableDefaultUI={false}
                streetViewControl={false}
                mapTypeControl={false}
                style={{ width: '100%', height: '100%' }}
                onClick={(ev) => {
                  const latLng = ev.detail.latLng;
                  if (!latLng) return;
                  void saveMyLocation(latLng.lat, latLng.lng, 25, labelInput.trim() || 'Titik Peta Pilihan');
                }}
              >
                <MapCameraController target={cameraTarget} />

                {locations.map((loc) => (
                  <AdvancedMarker
                    key={loc.userId}
                    position={{ lat: loc.lat, lng: loc.lng }}
                    title={loc.displayName}
                    onClick={() => focusLocation(loc)}
                  >
                    <div className="relative flex items-center justify-center animate-ios-pin-drop cursor-pointer select-none">
                      {/* Animated radar pulse rings */}
                      <span
                        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-14 w-14 rounded-full animate-ios-radar-pulse ${
                          loc.isMe ? 'bg-[#007AFF]/35' : 'bg-[#34C759]/35'
                        }`}
                      />
                      <span
                        className={`pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 h-14 w-14 rounded-full animate-ios-radar-pulse-delay ${
                          loc.isMe ? 'bg-[#007AFF]/25' : 'bg-[#34C759]/25'
                        }`}
                      />
                      {/* Avatar / Dot Marker */}
                      <div
                        className={`relative flex flex-col items-center ${
                          loc.isMe ? 'z-20' : 'z-10'
                        }`}
                      >
                        <div
                          className={`rounded-full p-[3px] shadow-[0_6px_18px_rgba(0,0,0,0.3)] ${
                            loc.isMe
                              ? 'bg-[#007AFF] animate-ios-pin-glow'
                              : 'bg-[#34C759]'
                          }`}
                        >
                          <Avatar
                            name={loc.displayName}
                            avatarUrl={loc.avatarUrl}
                            seed={loc.userId}
                            size="sm"
                          />
                        </div>
                        <span className="mt-1 rounded-full bg-white/95 dark:bg-[#1C1C1E]/95 px-2 py-0.5 text-[10px] font-semibold text-[#000000] dark:text-white shadow-sm whitespace-nowrap border border-black/10 dark:border-white/15">
                          {loc.isMe ? 'Saya' : loc.displayName.split(' ')[0]}
                        </span>
                      </div>
                    </div>
                  </AdvancedMarker>
                ))}

                {selectedLocation && (
                  <InfoWindow
                    position={{ lat: selectedLocation.lat, lng: selectedLocation.lng }}
                    pixelOffset={[0, -48]}
                    onCloseClick={() => setSelectedUserId(null)}
                  >
                    <div className="min-w-[190px] max-w-[240px] p-1 text-[#000000] space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-bold truncate">
                          {selectedLocation.isMe ? `${selectedLocation.displayName} (Anda)` : selectedLocation.displayName}
                        </span>
                        <span className="text-[10px] font-medium text-[#34C759] shrink-0">
                          {formatRelativeLocationTime(selectedLocation.updatedAt)}
                        </span>
                      </div>
                      {selectedLocation.label && (
                        <div className="text-[11px] font-medium text-[#3C3C43]">{selectedLocation.label}</div>
                      )}
                      {selectedLocation.note && (
                        <div className="rounded-md bg-[#F2F2F7] px-2 py-1 text-[11px] text-[#3C3C43]">
                          &ldquo;{selectedLocation.note}&rdquo;
                        </div>
                      )}
                      <div className="text-[10px] font-mono text-[#6D6D72]">
                        {selectedLocation.lat.toFixed(5)}, {selectedLocation.lng.toFixed(5)}
                        {selectedLocation.accuracy ? ` · ±${Math.round(selectedLocation.accuracy)}m` : ''}
                      </div>
                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          onClick={() => void handleCopyCoords(selectedLocation)}
                          className="inline-flex items-center gap-1 rounded-full bg-[#007AFF]/10 px-2.5 py-1 text-[11px] font-semibold text-[#007AFF] cursor-pointer"
                        >
                          <Copy className="h-3 w-3" /> Salin
                        </button>
                        <a
                          href={buildGoogleMapsExternalUrl(selectedLocation.lat, selectedLocation.lng)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-full bg-[#34C759]/12 px-2.5 py-1 text-[11px] font-semibold text-[#248A3D]"
                        >
                          <ExternalLink className="h-3 w-3" /> Maps
                        </a>
                      </div>
                    </div>
                  </InfoWindow>
                )}
              </GoogleMap>
            </APIProvider>
          ) : (
            <div className="flex h-full w-full items-center justify-center p-6 text-center">
              <div className="ios-grouped-card max-w-sm p-6 space-y-2">
                <MapPin className="mx-auto h-8 w-8 ios-accent-text" />
                <div className="text-[15px] font-semibold text-[#000000] dark:text-white">
                  Peta Google Maps Belum Aktif
                </div>
                <p className="text-[12px] text-[#8E8E93]">
                  Kunci <code>VITE_GOOGLE_MAPS_API_KEY</code> belum tersedia. Aktifkan Google Maps untuk menampilkan peta langsung.
                </p>
              </div>
            </div>
          )}

          {/* Animated Find My Radar Sweep Overlay */}
          {scanning && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-[#007AFF]/[0.04] backdrop-blur-[0.5px]">
              <div className="relative h-64 w-64 rounded-full border border-[#007AFF]/35">
                <div className="absolute inset-8 rounded-full border border-[#007AFF]/25" />
                <div className="absolute inset-16 rounded-full border border-[#007AFF]/20" />
                <div
                  className="absolute inset-0 rounded-full animate-ios-radar-sweep"
                  style={{
                    background:
                      'conic-gradient(from 0deg, rgba(0,122,255,0.34) 0deg, rgba(0,122,255,0.06) 60deg, transparent 85deg)',
                  }}
                />
                <div className="absolute inset-x-0 bottom-4 text-center">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-white/90 dark:bg-[#1C1C1E]/90 px-3 py-1 text-[11px] font-semibold ios-accent-text shadow-md">
                    <Compass className="h-3.5 w-3.5 animate-spin" /> Memindai lokasi...
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Floating hint pill positioned cleanly away from Google attribution */}
          <div className="pointer-events-none absolute left-3 top-3 max-w-[calc(100%-72px)] rounded-full bg-white/92 dark:bg-[#1C1C1E]/92 backdrop-blur-md px-3 py-1.5 text-[11px] font-medium text-[#3C3C43] dark:text-[#EBEBF5] shadow-sm border border-black/8 dark:border-white/10 truncate">
            Klik peta untuk pilih titik atau tekan <strong>Cek Lokasi Saya</strong>
          </div>
        </div>

        {/* Right / Bottom iOS Grouped Inset Control Panel */}
        <aside className="flex-1 lg:flex-none lg:w-[360px] xl:w-[390px] overflow-y-auto chat-scrollbar border-t lg:border-t-0 lg:border-l border-black/8 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#000000] p-3.5 sm:p-4 pb-24 lg:pb-6 space-y-4">
          {errorMsg && (
            <div className="rounded-[12px] border border-amber-300/70 dark:border-amber-800/70 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2.5 text-[12px] text-amber-900 dark:text-amber-200 flex items-start justify-between gap-2">
              <span>{errorMsg}</span>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          )}

          {/* My Location Card */}
          <section className="space-y-1.5">
            <h2 className="px-2 text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6D6D72] dark:text-[#8E8E93]">
              Lokasi Saya
            </h2>
            <div className="ios-grouped-card p-3.5 space-y-3">
              <div className="flex items-center gap-3">
                <div className="relative">
                  <Avatar name={user.displayName} avatarUrl={user.avatarUrl} seed={user.id} size="md" />
                  {myLocation && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-[#34C759] border-2 border-white dark:border-[#1C1C1E]" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-[15px] font-semibold text-[#000000] dark:text-white truncate">
                    {user.displayName}
                  </div>
                  <div className="text-[12px] text-[#8E8E93] truncate">
                    {myLocation
                      ? `${myLocation.lat.toFixed(5)}, ${myLocation.lng.toFixed(5)} · ${formatRelativeLocationTime(myLocation.updatedAt)}`
                      : 'Belum dibagikan ke teman'}
                  </div>
                </div>
                {myLocation && (
                  <button
                    type="button"
                    onClick={() => focusLocation(myLocation)}
                    aria-label="Fokus ke lokasi saya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full ios-accent-soft ios-accent-text cursor-pointer"
                  >
                    <Navigation className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2">
                <input
                  value={labelInput}
                  onChange={(e) => setLabelInput(e.target.value)}
                  placeholder="Label tempat (mis. Kemang, Kampus, Rumah)"
                  className="h-9 rounded-[10px] border border-black/8 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[13px] text-[#000000] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 ios-accent-ring"
                />
                <input
                  value={noteInput}
                  onChange={(e) => setNoteInput(e.target.value)}
                  placeholder="Catatan singkat (mis. Lagi ngopi santai ☕)"
                  className="h-9 rounded-[10px] border border-black/8 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[13px] text-[#000000] dark:text-white placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 ios-accent-ring"
                />
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleToggleLiveWatch}
                  className={`flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-full text-[12px] font-semibold transition-all cursor-pointer ${
                    liveWatching
                      ? 'bg-[#34C759] text-white'
                      : 'ios-accent-soft ios-accent-text'
                  }`}
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${liveWatching ? 'animate-spin' : ''}`} />
                  {liveWatching ? 'Live GPS Aktif' : 'Pantau Live GPS'}
                </button>
                {myLocation ? (
                  <button
                    type="button"
                    onClick={() => void handleStopSharing()}
                    disabled={sharingBusy}
                    className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#FF3B30]/12 text-[12px] font-semibold text-[#FF3B30] hover:bg-[#FF3B30]/20 cursor-pointer"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    Hentikan Berbagi
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      void saveMyLocation(
                        DEFAULT_CENTER.lat,
                        DEFAULT_CENTER.lng,
                        50,
                        labelInput.trim() || 'Jakarta Pusat',
                      )
                    }
                    className="flex-1 h-9 inline-flex items-center justify-center gap-1.5 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] text-[12px] font-semibold text-[#000000] dark:text-white cursor-pointer"
                  >
                    <MapPin className="h-3.5 w-3.5" />
                    Pin Jakarta
                  </button>
                )}
              </div>
            </div>
          </section>

          {/* Other Users' Shared Locations */}
          <section className="space-y-1.5">
            <div className="flex items-center justify-between px-2">
              <h2 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6D6D72] dark:text-[#8E8E93]">
                Lokasi Orang Lain ({otherLocations.length})
              </h2>
              <span className="text-[11px] text-[#8E8E93]">Hanya yang mengizinkan</span>
            </div>

            {loading ? (
              <div className="ios-grouped-card p-6 text-center text-[13px] text-[#8E8E93]">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                Memuat lokasi aktif...
              </div>
            ) : otherLocations.length === 0 ? (
              <div className="ios-grouped-card p-6 text-center space-y-1.5">
                <Users className="mx-auto h-7 w-7 text-[#8E8E93]" />
                <div className="text-[14px] font-semibold text-[#000000] dark:text-white">
                  Belum ada teman membagikan lokasi
                </div>
                <p className="text-[12px] text-[#8E8E93] leading-relaxed">
                  Saat teman Anda mengaktifkan <strong>Cek Lokasi Saya</strong> di halaman ini, pin animasi & jaraknya otomatis muncul di peta.
                </p>
              </div>
            ) : (
              <div className="ios-grouped-card overflow-hidden divide-y divide-[#C6C6C8]/50 dark:divide-[#38383A]">
                {otherLocations.map((loc) => {
                  const distanceKm = myLocation
                    ? haversineDistanceKm(myLocation.lat, myLocation.lng, loc.lat, loc.lng)
                    : null;
                  const active = selectedUserId === loc.userId;
                  return (
                    <button
                      key={loc.userId}
                      type="button"
                      onClick={() => focusLocation(loc)}
                      className={`flex w-full items-center gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                        active ? 'ios-accent-soft' : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <Avatar
                        name={loc.displayName}
                        avatarUrl={loc.avatarUrl}
                        seed={loc.userId}
                        size="md"
                        online={loc.isOnline}
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-[14px] font-semibold text-[#000000] dark:text-white">
                            {loc.displayName}
                          </span>
                          {distanceKm !== null && (
                            <span className="shrink-0 rounded-full bg-[#34C759]/15 px-2 py-0.5 text-[10px] font-semibold text-[#248A3D] dark:text-[#30D158]">
                              {formatDistanceId(distanceKm)}
                            </span>
                          )}
                        </div>
                        <div className="truncate text-[12px] text-[#8E8E93]">
                          {loc.label || `${loc.lat.toFixed(4)}, ${loc.lng.toFixed(4)}`}
                        </div>
                        {loc.note && (
                          <div className="truncate text-[11px] ios-accent-text mt-0.5">
                            &ldquo;{loc.note}&rdquo;
                          </div>
                        )}
                      </div>
                      <span className="text-[11px] text-[#8E8E93] shrink-0">
                        {formatRelativeLocationTime(loc.updatedAt)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>

          {/* Privacy & Terms Transparency */}
          <div className="rounded-[12px] bg-white/70 dark:bg-[#1C1C1E]/70 px-3.5 py-2.5 text-[11px] text-[#8E8E93] leading-relaxed flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#34C759] mt-0.5" />
            <span>
              Berbagi lokasi bersifat <strong>sukarela & dapat dihentikan kapan saja</strong>. Peta menggunakan{' '}
              <a
                href="https://maps.google.com/help/terms_maps/"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:opacity-80"
              >
                Google Maps End User Terms
              </a>
              .
            </span>
          </div>
        </aside>
      </div>
    </div>
  );
}
