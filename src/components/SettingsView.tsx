import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  Download,
  Globe,
  HelpCircle,
  Keyboard,
  Laptop,
  Loader2,
  Lock,
  LogOut,
  MessageCircle,
  Mic,
  Palette,
  Play,
  Search,
  Shield,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  Star,
  Trash2,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  StorageStatsDTO,
  UserPrivacySettingsDTO,
  UserProfile,
  UserSessionDTO,
} from '../types/chat';
import { formatFileSize, formatRoomTimestamp } from '../utils/chatLogic';
import {
  clearObrolDraftCache,
  estimateLocalStorageBytes,
  IOS_ACCENT_PRESETS,
  triggerHaptic,
  type BubbleStyleKey,
  type FontScaleKey,
  type IosClientPreferences,
  type WallpaperPresetKey,
} from '../utils/iosPreferences';
import {
  SOUND_CATEGORIES,
  SOUND_TONE_OPTIONS,
  filterSoundTones,
  playPreviewTone,
  type SoundCategory,
  type SoundPreferences,
  type SoundTone,
} from '../utils/sound';
import { useLanguage } from '../contexts/LanguageContext';
import { LANGUAGE_OPTIONS, type TranslationKey } from '../utils/i18n';
import type { ThemeMode } from '../utils/theme';
import { Avatar } from './Avatar';
import { IosToggle } from './IosToggle';

interface SettingsViewProps {
  user: UserProfile;
  theme: ThemeMode;
  soundPrefs: SoundPreferences;
  iosPrefs: IosClientPreferences;
  onSetTheme: (theme: ThemeMode) => void;
  onChangeSoundPrefs: (prefs: SoundPreferences) => void;
  onChangeIosPrefs: (prefs: IosClientPreferences) => void;
  onOpenAudioSettings: () => void;
  onOpenStarred: () => void;
  onLockNow: () => void;
  onUserUpdated: (user: UserProfile) => void;
  onSettingsChanged: (settings: UserPrivacySettingsDTO) => void;
  onLogout: () => void;
}

const WALLPAPER_OPTIONS: Array<{
  key: WallpaperPresetKey;
  label: string;
  swatchClass: string;
  serverValue: 'clean' | 'sand' | 'teal' | 'grid';
}> = [
  {
    key: 'ios-clean',
    label: 'Polos iOS',
    swatchClass: 'bg-white border border-black/15 dark:bg-[#000000] dark:border-white/20',
    serverValue: 'clean',
  },
  {
    key: 'sky',
    label: 'Langit',
    swatchClass: 'bg-gradient-to-br from-[#DCEEFF] to-[#F4F9FF] dark:from-[#081F3D] dark:to-[#040D1A]',
    serverValue: 'clean',
  },
  {
    key: 'sand',
    label: 'Pasir',
    swatchClass: 'bg-gradient-to-br from-[#F7E8D0] to-[#FBF5EC] dark:from-[#2B231A] dark:to-[#110E0B]',
    serverValue: 'sand',
  },
  {
    key: 'lavender',
    label: 'Lavender',
    swatchClass: 'bg-gradient-to-br from-[#E7DFFF] to-[#F8F5FF] dark:from-[#1D1538] dark:to-[#0B0814]',
    serverValue: 'clean',
  },
  {
    key: 'midnight',
    label: 'Malam OLED',
    swatchClass: 'bg-[#E5E5EA] dark:bg-[#000000] border border-black/10 dark:border-white/25',
    serverValue: 'clean',
  },
  {
    key: 'grid',
    label: 'Kisi Halus',
    swatchClass: 'chat-wallpaper-grid bg-[#F2F2F7] dark:bg-[#0A0A0C]',
    serverValue: 'grid',
  },
];

const BUBBLE_STYLE_OPTIONS: Array<{ key: BubbleStyleKey; label: string; desc: string }> = [
  { key: 'ios', label: 'Klasik iPhone', desc: 'Gelembung berkelompok khas iMessage' },
  { key: 'rounded', label: 'Membulat Lembut', desc: 'Sudut besar penuh di setiap pesan' },
  { key: 'compact', label: 'Ringkas', desc: 'Jarak rapat untuk banyak pesan sekaligus' },
];

const FONT_SCALE_OPTIONS: Array<{ key: FontScaleKey; label: string; sampleClass: string; serverValue: 'small' | 'normal' | 'large' }> = [
  { key: 'small', label: 'Kecil', sampleClass: 'text-[12px]', serverValue: 'small' },
  { key: 'normal', label: 'Normal', sampleClass: 'text-[14px]', serverValue: 'normal' },
  { key: 'large', label: 'Besar', sampleClass: 'text-[16px]', serverValue: 'large' },
  { key: 'xlarge', label: 'Ekstra', sampleClass: 'text-[18px]', serverValue: 'large' },
];

const RINGTONE_OPTIONS: Array<{ key: IosClientPreferences['callRingtone']; label: string; previewTone: SoundPreferences['tone'] }> = [
  { key: 'reflection', label: 'Refleksi (iPhone)', previewTone: 'tritone' },
  { key: 'classic', label: 'Klasik', previewTone: 'bell' },
  { key: 'chime', label: 'Chime Lembut', previewTone: 'chime' },
  { key: 'silent', label: 'Senyap', previewTone: 'soft' },
];

const LOCK_TIMEOUT_OPTIONS = [
  { value: 0, label: 'Segera' },
  { value: 1, label: 'Setelah 1 menit' },
  { value: 5, label: 'Setelah 5 menit' },
  { value: 15, label: 'Setelah 15 menit' },
  { value: 60, label: 'Setelah 1 jam' },
];

function IosIconTile({ bg, children }: { bg: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex h-[29px] w-[29px] shrink-0 items-center justify-center rounded-[7px] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] ${bg}`}
    >
      {children}
    </span>
  );
}

function SectionLabel({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className="px-4 pb-1.5">
      <h2 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6D6D72] dark:text-[#8E8E93]">
        {title}
      </h2>
      {subtitle && (
        <p className="mt-0.5 text-[11px] text-[#8E8E93]">{subtitle}</p>
      )}
    </div>
  );
}

function RowDivider() {
  return <div className="ml-[54px] h-[0.5px] bg-[#C6C6C8]/65 dark:bg-[#38383A]" />;
}

export function SettingsView({
  user,
  theme,
  soundPrefs,
  iosPrefs,
  onSetTheme,
  onChangeSoundPrefs,
  onChangeIosPrefs,
  onOpenAudioSettings,
  onOpenStarred,
  onLockNow,
  onUserUpdated,
  onSettingsChanged,
  onLogout,
}: SettingsViewProps) {
  const { language, setLanguage, t } = useLanguage();
  const [settings, setSettings] = useState<UserPrivacySettingsDTO | null>(null);
  const [sessions, setSessions] = useState<UserSessionDTO[]>([]);
  const [storage, setStorage] = useState<StorageStatsDTO | null>(null);
  const [blocked, setBlocked] = useState<Array<{ id: number; displayName: string }>>([]);
  const [displayName, setDisplayName] = useState(user.displayName);
  const [username, setUsername] = useState(user.username || '');
  const [about, setAbout] = useState(user.about || 'Hai! Saya menggunakan Obrol.');
  const [hasTwoFactorPin, setHasTwoFactorPin] = useState(Boolean(user.hasTwoFactorPin));
  const [hasChatLockPin, setHasChatLockPin] = useState(Boolean(user.hasChatLockPin));
  const [pinInput, setPinInput] = useState('');
  const [twoFaInput, setTwoFaInput] = useState('');
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [profileExpanded, setProfileExpanded] = useState(false);
  const [shortcutsExpanded, setShortcutsExpanded] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [localCacheBytes, setLocalCacheBytes] = useState(() => estimateLocalStorageBytes());
  const [notifPermission, setNotifPermission] = useState<string>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported',
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [soundCategory, setSoundCategory] = useState<'Semua' | SoundCategory>('Semua');
  const [previewingTone, setPreviewingTone] = useState<SoundTone | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const previewTimerRef = useRef<number | null>(null);
  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2400);
  }, []);

  const triggerTonePreview = useCallback(
    (tone: SoundTone) => {
      playPreviewTone(tone, soundPrefs.volume || 0.65);
      setPreviewingTone(tone);
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
      previewTimerRef.current = window.setTimeout(() => setPreviewingTone(null), 850);
    },
    [soundPrefs.volume],
  );

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const onSettingsChangedRef = useRef(onSettingsChanged);
  useEffect(() => {
    onSettingsChangedRef.current = onSettingsChanged;
  }, [onSettingsChanged]);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/settings');
      if (res.ok) {
        const data = (await res.json()) as {
          settings: UserPrivacySettingsDTO;
          sessions: UserSessionDTO[];
          storage: StorageStatsDTO;
          blockedUsers: Array<{ id: number; displayName: string }>;
          profile: {
            displayName: string;
            username: string | null;
            about: string;
            hasTwoFactorPin: boolean;
            hasChatLockPin: boolean;
          };
        };
        setSettings(data.settings);
        setSessions(data.sessions ?? []);
        setStorage(data.storage);
        setBlocked(data.blockedUsers ?? []);
        setDisplayName(data.profile.displayName);
        setUsername(data.profile.username || '');
        setAbout(data.profile.about || '');
        setHasTwoFactorPin(data.profile.hasTwoFactorPin);
        setHasChatLockPin(data.profile.hasChatLockPin);
        setLocalCacheBytes(estimateLocalStorageBytes());
        onSettingsChangedRef.current(data.settings);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const patchSettings = async (patch: Partial<UserPrivacySettingsDTO>, msg = 'Pengaturan disimpan.') => {
    const res = await authFetch('/api/settings', {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const data = (await res.json()) as { settings: UserPrivacySettingsDTO };
      setSettings(data.settings);
      onSettingsChanged(data.settings);
      notify(msg);
    } else {
      notify('Gagal menyimpan pengaturan.');
    }
  };

  const updateIosPref = <K extends keyof IosClientPreferences>(
    key: K,
    value: IosClientPreferences[K],
    toastMsg?: string,
  ) => {
    triggerHaptic(iosPrefs.hapticsEnabled, 8);
    onChangeIosPrefs({ ...iosPrefs, [key]: value });
    if (toastMsg) notify(toastMsg);
  };

  const updateSoundPref = <K extends keyof SoundPreferences>(
    key: K,
    value: SoundPreferences[K],
    toastMsg?: string,
  ) => {
    triggerHaptic(iosPrefs.hapticsEnabled, 8);
    onChangeSoundPrefs({ ...soundPrefs, [key]: value });
    if (toastMsg) notify(toastMsg);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({ displayName, username, about }),
      });
      if (res.ok) {
        const data = (await res.json()) as { user?: UserProfile };
        if (data.user) onUserUpdated(data.user);
        notify('Profil berhasil diperbarui.');
        setProfileExpanded(false);
      } else {
        const err = (await res.json().catch(() => ({}))) as { error?: string };
        notify(err.error || 'Gagal menyimpan profil.');
      }
    } finally {
      setSavingProfile(false);
    }
  };

  const handleSavePin = async (kind: 'chatLock' | 'twoFactor', value: string, remove = false) => {
    const res = await authFetch('/api/security/pin', {
      method: 'POST',
      body: JSON.stringify({ kind, pin: value, remove }),
    });
    const data = (await res.json()) as { enabled?: boolean; error?: string };
    if (!res.ok) {
      notify(data.error || 'Gagal memperbarui PIN.');
      return;
    }
    if (kind === 'chatLock') {
      setHasChatLockPin(Boolean(data.enabled));
      setPinInput('');
      if (remove && iosPrefs.appLockEnabled) {
        onChangeIosPrefs({ ...iosPrefs, appLockEnabled: false });
      }
    } else {
      setHasTwoFactorPin(Boolean(data.enabled));
      setTwoFaInput('');
    }
    notify(remove ? 'PIN berhasil dihapus.' : 'PIN keamanan diaktifkan.');
  };

  const handleRevokeSession = async (sid: string) => {
    const res = await authFetch(`/api/sessions/${sid}`, { method: 'DELETE' });
    if (res.ok) {
      const data = (await res.json()) as { sessions: UserSessionDTO[] };
      setSessions(data.sessions);
      notify('Perangkat berhasil diputuskan.');
    }
  };

  const handleRequestBrowserNotif = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      notify('Browser tidak mendukung notifikasi desktop.');
      return;
    }
    const perm = await Notification.requestPermission();
    setNotifPermission(perm);
    if (perm === 'granted') {
      updateSoundPref('browserNotifications', true, 'Notifikasi browser diaktifkan.');
    } else {
      updateSoundPref('browserNotifications', false, 'Izin notifikasi ditolak browser.');
    }
  };

  const handleTestNotification = () => {
    if (typeof window === 'undefined' || !('Notification' in window) || Notification.permission !== 'granted') {
      notify('Aktifkan izin notifikasi browser terlebih dahulu.');
      return;
    }
    try {
      new Notification('Obrol · Notifikasi Percobaan', {
        body: iosPrefs.notificationPreview
          ? 'Pesan contoh: Halo! Tampilan tema iPhone siap digunakan.'
          : '1 pesan baru',
      });
      notify('Notifikasi percobaan dikirim.');
    } catch {
      notify('Gagal menampilkan notifikasi.');
    }
  };

  const handleClearDraftCache = () => {
    const removed = clearObrolDraftCache();
    setLocalCacheBytes(estimateLocalStorageBytes());
    notify(removed > 0 ? `${removed} cache draft dihapus.` : 'Tidak ada cache draft tersisa.');
  };

  const handleExportBackup = async () => {
    const res = await authFetch('/api/backup/export');
    if (!res.ok) {
      notify('Gagal mengunduh cadangan.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'obrol-backup.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    notify('Cadangan JSON berhasil diunduh.');
  };

  const handleDeleteAccount = async () => {
    const res = await authFetch('/api/account', {
      method: 'DELETE',
      body: JSON.stringify({ confirm: deleteConfirmText }),
    });
    if (res.ok) {
      onLogout();
    } else {
      const data = (await res.json()) as { error?: string };
      notify(data.error || 'Konfirmasi tidak sesuai.');
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const matches = useMemo(() => {
    return (keywords: string) => !q || keywords.toLowerCase().includes(q);
  }, [q]);

  const showProfile = matches('profil akun nama username bio info tentang avatar edit email telepon keluar logout profile account');
  const showLanguage = matches('bahasa language wilayah region indonesia english inggris locale terjemahan lokal');
  const showAppearance = matches(
    'tampilan tema iphone gelap terang sistem otomatis aksen warna biru hijau pink indigo orange wallpaper latar belakang font ukuran teks gelembung kaca glass animasi efek motion appearance theme',
  );
  const showChats = matches(
    'obrolan chat kirim enter timestamp waktu arsip media foto bintang starred cadangan backup json ekspor chats',
  );
  const showNotifications = matches(
    'notifikasi suara efek nada dering tri-tone note aurora bamboo chord tetesan air pulse chime lonceng bel pop volume getar haptic pratinjau jangan ganggu dnd browser desktop notifications sound',
  );
  const showCalls = matches(
    'suara panggilan audio mikrofon speaker agora gema echo bising noise gain hemat data kuota perangkat calls',
  );
  const showPrivacy = matches(
    'privasi keamanan pin kunci aplikasi lock dua langkah 2fa scrypt centang ganda dibaca terakhir dilihat online foto profil mengetik blokir ai asisten privacy security',
  );
  const showStorage = matches(
    'penyimpanan data statistik pesan lampiran ukuran wi-fi seluler unduh otomatis cache draft bersihkan storage',
  );
  const showDevices = matches('perangkat tertaut sesi aktif login laptop ponsel putuskan keluar devices sessions');
  const showHelp = matches('bantuan tentang versi panduan tekan lama multi pilih shortcut pintasan keyboard help shortcuts');
  const showDanger = matches('hapus akun permanen keluar logout bahaya delete account');

  const noResults =
    Boolean(q) &&
    !showProfile &&
    !showLanguage &&
    !showAppearance &&
    !showChats &&
    !showNotifications &&
    !showCalls &&
    !showPrivacy &&
    !showStorage &&
    !showDevices &&
    !showHelp &&
    !showDanger;

  if (loading || !settings) {
    return (
      <div className="flex flex-1 items-center justify-center gap-2.5 bg-[#F2F2F7] dark:bg-[#000000] text-[13px] text-[#8E8E93]">
        <Loader2 className="h-4 w-4 animate-spin" /> {t('settings.loading')}
      </div>
    );
  }

  const providerLabel = user.authProvider === 'google' ? 'Google' : 'Nomor Telepon (SMS)';
  const activeAccent = IOS_ACCENT_PRESETS.find((p) => p.key === iosPrefs.accent) ?? IOS_ACCENT_PRESETS[0];

  return (
    <div className="flex h-full w-full flex-col bg-[#F2F2F7] dark:bg-[#000000] overflow-hidden">
      {/* Frosted iOS Top Header */}
      <header className="ios-glass sticky top-0 z-20 shrink-0 px-4 sm:px-6 pt-3 pb-3">
        <div className="mx-auto max-w-2xl">
          <div className="flex items-center justify-between gap-3">
            <h1 className="text-[28px] sm:text-[32px] font-bold tracking-[-0.03em] text-[#000000] dark:text-[#FFFFFF] leading-none">
              {t('settings.title')}
            </h1>
            {toast && (
              <span className="inline-flex items-center gap-1.5 rounded-full ios-accent-bg px-3 py-1 text-[12px] font-medium text-white shadow-sm animate-ios-context-pop">
                <Check className="h-3.5 w-3.5" /> {toast}
              </span>
            )}
          </div>

          {/* Spotlight Search */}
          <div className="relative mt-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#8E8E93]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t('settings.searchPlaceholder')}
              aria-label={t('settings.searchAria')}
              className="w-full h-9 rounded-[10px] bg-[#767680]/12 dark:bg-[#1C1C1E] pl-9 pr-8 text-[14px] text-[#000000] dark:text-[#FFFFFF] placeholder:text-[#8E8E93] focus:outline-none focus:ring-2 ios-accent-ring transition-all"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Bersihkan pencarian"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#8E8E93]/35 text-white cursor-pointer"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-y-auto chat-scrollbar px-3.5 sm:px-6 pt-4 pb-24 md:pb-10">
        <div className="mx-auto max-w-2xl space-y-6">
          {noResults && (
            <div className="ios-grouped-card px-5 py-10 text-center space-y-2">
              <Search className="mx-auto h-7 w-7 text-[#8E8E93]" />
              <div className="text-[15px] font-semibold text-[#000000] dark:text-white">
                Tidak ada hasil untuk &ldquo;{searchQuery}&rdquo;
              </div>
              <p className="text-[13px] text-[#8E8E93]">
                Coba kata kunci lain seperti Tema, Aksen, Suara, PIN, atau Cadangan.
              </p>
            </div>
          )}

          {/* 1. Profile Hero Card */}
          {showProfile && (
            <section>
              <div className="ios-grouped-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setProfileExpanded((v) => !v)}
                  className="flex w-full items-center gap-3.5 px-4 py-3.5 text-left transition-colors hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer"
                >
                  <Avatar
                    name={user.displayName}
                    avatarUrl={user.avatarUrl}
                    seed={user.id}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[17px] font-semibold tracking-[-0.01em] text-[#000000] dark:text-white truncate">
                      {user.displayName}
                    </div>
                    <div className="text-[13px] text-[#8E8E93] truncate">
                      {user.username ? `@${user.username} · ` : ''}
                      {user.phoneNumber || user.email || providerLabel}
                    </div>
                    <div className="mt-0.5 text-[12px] ios-accent-text truncate">
                      {about || 'Hai! Saya menggunakan Obrol.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0 text-[#C7C7CC] dark:text-[#636366]">
                    <span className="hidden sm:inline text-[13px] text-[#8E8E93]">
                      {profileExpanded ? 'Tutup' : 'Edit'}
                    </span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform duration-200 ${
                        profileExpanded ? 'rotate-180' : ''
                      }`}
                    />
                  </div>
                </button>

                {profileExpanded && (
                  <form
                    onSubmit={(e) => void handleSaveProfile(e)}
                    className="border-t border-[#C6C6C8]/50 dark:border-[#38383A] bg-[#F9F9FB] dark:bg-[#141416] px-4 py-4 space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-medium uppercase tracking-wide text-[#8E8E93] mb-1">
                          Nama Tampilan
                        </label>
                        <input
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          required
                          className="w-full h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] px-3 text-[14px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium uppercase tracking-wide text-[#8E8E93] mb-1">
                          Username
                        </label>
                        <input
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="mis. alya.putri"
                          className="w-full h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] px-3 text-[14px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[11px] font-medium uppercase tracking-wide text-[#8E8E93] mb-1">
                        Bio / Tentang Saya
                      </label>
                      <input
                        value={about}
                        onChange={(e) => setAbout(e.target.value)}
                        className="w-full h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] px-3 text-[14px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[12px] text-[#8E8E93]">
                        Masuk melalui {providerLabel}
                      </span>
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full ios-accent-bg px-4 text-[13px] font-semibold text-white transition-opacity disabled:opacity-60 cursor-pointer"
                      >
                        {savingProfile && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Simpan Profil
                      </button>
                    </div>
                  </form>
                )}

                <RowDivider />
                <div className="flex items-center justify-between gap-3 px-4 py-2.5 text-[14px]">
                  <div className="flex items-center gap-3 min-w-0">
                    <IosIconTile bg="bg-[#007AFF]">
                      <Star className="h-4 w-4" />
                    </IosIconTile>
                    <button
                      type="button"
                      onClick={onOpenStarred}
                      className="text-left text-[#000000] dark:text-white hover:opacity-80 cursor-pointer"
                    >
                      {t('settings.starredMessages')}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenStarred}
                    className="flex items-center gap-1 text-[13px] text-[#8E8E93] cursor-pointer"
                  >
                    {storage?.starredCount ?? 0}
                    <ChevronRight className="h-4 w-4 text-[#C7C7CC] dark:text-[#636366]" />
                  </button>
                </div>

                <RowDivider />
                <button
                  type="button"
                  onClick={onLogout}
                  className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] text-[#FF3B30] hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer"
                >
                  <IosIconTile bg="bg-[#FF3B30]">
                    <LogOut className="h-4 w-4" />
                  </IosIconTile>
                  <span className="font-medium">{t('settings.logout')}</span>
                </button>
              </div>
            </section>
          )}

          {/* 1b. Bahasa Aplikasi / App Language (localStorage) */}
          {showLanguage && (
            <section>
              <SectionLabel title={t('settings.sectionLanguage')} />
              <div className="ios-grouped-card overflow-hidden">
                <div className="flex items-center gap-3 px-4 py-3 border-b border-black/[0.06] dark:border-white/[0.08]">
                  <IosIconTile bg="bg-[#007AFF]">
                    <Globe className="h-4 w-4" />
                  </IosIconTile>
                  <div className="min-w-0">
                    <div className="text-[15px] font-medium text-[#000000] dark:text-white">
                      {t('settings.languageTitle')}
                    </div>
                    <div className="text-[12px] text-[#8E8E93]">
                      {t('settings.languageSubtitle')}
                    </div>
                  </div>
                </div>
                <div className="divide-y divide-black/[0.06] dark:divide-white/[0.08]">
                  {LANGUAGE_OPTIONS.map((opt) => {
                    const active = language === opt.key;
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          setLanguage(opt.key);
                          notify(
                            opt.key === 'id'
                              ? t('settings.languageSavedId')
                              : t('settings.languageSavedEn'),
                          );
                        }}
                        aria-pressed={active}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                          active
                            ? 'ios-accent-soft'
                            : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.04]'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-[20px] leading-none" aria-hidden="true">
                            {opt.flag}
                          </span>
                          <div className="min-w-0">
                            <div
                              className={`text-[15px] font-medium truncate ${
                                active ? 'ios-accent-text font-semibold' : 'text-[#000000] dark:text-white'
                              }`}
                            >
                              {opt.label}
                            </div>
                            <div className="text-[11px] text-[#8E8E93] truncate">{opt.desc}</div>
                          </div>
                        </div>
                        <span
                          className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full transition-all ${
                            active
                              ? 'ios-accent-bg text-white'
                              : 'border border-black/15 dark:border-white/20'
                          }`}
                        >
                          {active && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </section>
          )}

          {/* 2. Appearance & iPhone Theme */}
          {showAppearance && (
            <section>
              <SectionLabel title={t('settings.sectionAppearance')} />
              <div className="ios-grouped-card overflow-hidden">
                {/* Theme Segmented Control */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#5856D6]">
                      <Palette className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">{t('settings.themeMode')}</div>
                      <div className="text-[12px] text-[#8E8E93]">{t('settings.themeModeSubtitle')}</div>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 rounded-[9px] bg-[#767680]/12 dark:bg-[#2C2C2E] p-0.5">
                    {(
                      [
                        { key: 'light', label: t('settings.themeLight') },
                        { key: 'dark', label: t('settings.themeDark') },
                        { key: 'system', label: t('settings.themeSystem') },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          onSetTheme(opt.key);
                          void patchSettings({ themePreference: opt.key }, `Mode ${opt.label} aktif.`);
                        }}
                        className={`h-8 rounded-[7px] text-[13px] font-medium transition-all cursor-pointer ${
                          theme === opt.key
                            ? 'bg-white dark:bg-[#636366] text-[#000000] dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)]'
                            : 'text-[#6D6D72] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <RowDivider />

                {/* Accent Color Picker */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] text-[#000000] dark:text-white">{t('settings.accentColor')}</span>
                    <span className="text-[13px] ios-accent-text font-medium">{activeAccent.label}</span>
                  </div>
                  <div className="grid grid-cols-6 gap-2.5">
                    {IOS_ACCENT_PRESETS.map((preset) => {
                      const active = iosPrefs.accent === preset.key;
                      return (
                        <button
                          key={preset.key}
                          type="button"
                          onClick={() => updateIosPref('accent', preset.key, `Aksen ${preset.label} dipilih.`)}
                          aria-label={preset.label}
                          title={preset.label}
                          className={`group relative mx-auto flex h-9 w-9 items-center justify-center rounded-full transition-transform active:scale-90 cursor-pointer ${
                            active ? 'ring-2 ring-offset-2 ring-offset-white dark:ring-offset-[#1C1C1E]' : ''
                          }`}
                          style={{
                            backgroundColor: preset.hex,
                            boxShadow: active ? `0 0 0 2px ${preset.hex}40` : undefined,
                          }}
                        >
                          {active && <Check className="h-4 w-4 text-white drop-shadow-sm" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <RowDivider />

                {/* Wallpaper Presets */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="text-[15px] text-[#000000] dark:text-white">Wallpaper Ruang Obrolan</div>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {WALLPAPER_OPTIONS.map((wp) => {
                      const active = iosPrefs.wallpaper === wp.key;
                      return (
                        <button
                          key={wp.key}
                          type="button"
                          onClick={() => {
                            updateIosPref('wallpaper', wp.key, `Wallpaper ${wp.label} diterapkan.`);
                            void patchSettings({ wallpaper: wp.serverValue }, `Wallpaper ${wp.label} disimpan.`);
                          }}
                          className={`flex flex-col items-center gap-1.5 rounded-[11px] p-1.5 transition-all cursor-pointer ${
                            active ? 'ios-accent-soft ring-1.5 ios-accent-ring' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div className={`h-11 w-full rounded-[8px] ${wp.swatchClass}`} />
                          <span className="text-[11px] font-medium text-[#3C3C43] dark:text-[#EBEBF5] truncate w-full text-center">
                            {wp.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <RowDivider />

                {/* Font Scale */}
                <div className="px-4 py-3.5 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] text-[#000000] dark:text-white">Ukuran Teks</span>
                    <span className="text-[12px] text-[#8E8E93]">Pratinjau langsung</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1.5 rounded-[9px] bg-[#767680]/12 dark:bg-[#2C2C2E] p-0.5">
                    {FONT_SCALE_OPTIONS.map((opt) => (
                      <button
                        key={opt.key}
                        type="button"
                        onClick={() => {
                          updateIosPref('fontScale', opt.key, `Ukuran teks ${opt.label}.`);
                          void patchSettings({ fontSize: opt.serverValue }, `Ukuran teks ${opt.label}.`);
                        }}
                        className={`h-8 rounded-[7px] text-[12px] font-medium transition-all cursor-pointer ${
                          iosPrefs.fontScale === opt.key
                            ? 'bg-white dark:bg-[#636366] text-[#000000] dark:text-white shadow-[0_1px_3px_rgba(0,0,0,0.14)]'
                            : 'text-[#6D6D72] dark:text-[#AEAEB2]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <div className="rounded-[12px] bg-[#F2F2F7] dark:bg-[#000000] p-3 flex flex-col gap-1.5">
                    <div
                      className={`self-start max-w-[82%] rounded-[16px] rounded-bl-[5px] bg-[#E9E9EB] dark:bg-[#262629] px-3 py-1.5 text-[#000000] dark:text-white ${
                        FONT_SCALE_OPTIONS.find((f) => f.key === iosPrefs.fontScale)?.sampleClass ?? 'text-[14px]'
                      }`}
                    >
                      Hai! Sudah lihat tampilan iPhone baru?
                    </div>
                    <div
                      className={`self-end max-w-[82%] rounded-[16px] rounded-br-[5px] ios-accent-bg px-3 py-1.5 text-white ${
                        FONT_SCALE_OPTIONS.find((f) => f.key === iosPrefs.fontScale)?.sampleClass ?? 'text-[14px]'
                      }`}
                    >
                      Sudah dong, rapi dan halus sekali ✨
                    </div>
                  </div>
                </div>

                <RowDivider />

                {/* Bubble Style */}
                <div className="px-4 py-3.5 space-y-2">
                  <div className="text-[15px] text-[#000000] dark:text-white">Gaya Gelembung Pesan</div>
                  <div className="space-y-1.5">
                    {BUBBLE_STYLE_OPTIONS.map((style) => {
                      const active = iosPrefs.bubbleStyle === style.key;
                      return (
                        <button
                          key={style.key}
                          type="button"
                          onClick={() => updateIosPref('bubbleStyle', style.key, `Gaya ${style.label} aktif.`)}
                          className={`flex w-full items-center justify-between gap-3 rounded-[10px] px-3 py-2 text-left transition-colors cursor-pointer ${
                            active ? 'ios-accent-soft' : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <div>
                            <div className="text-[14px] font-medium text-[#000000] dark:text-white">{style.label}</div>
                            <div className="text-[12px] text-[#8E8E93]">{style.desc}</div>
                          </div>
                          {active && <Check className="h-4 w-4 ios-accent-text shrink-0" />}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <RowDivider />

                {/* Frosted Glass Toggle */}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div>
                    <div className="text-[15px] text-[#000000] dark:text-white">Efek Kaca Buram (Blur)</div>
                    <div className="text-[12px] text-[#8E8E93]">Bilah atas dan bawah transparan khas iOS</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.glassEffects}
                    onChange={(next) => updateIosPref('glassEffects', next)}
                    ariaLabel="Efek kaca buram"
                  />
                </div>

                <RowDivider />

                {/* Reduced Motion Toggle */}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div>
                    <div className="text-[15px] text-[#000000] dark:text-white">Kurangi Animasi</div>
                    <div className="text-[12px] text-[#8E8E93]">Gerakan lebih tenang untuk kenyamanan mata</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.reducedMotion}
                    onChange={(next) => updateIosPref('reducedMotion', next)}
                    ariaLabel="Kurangi animasi"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 3. Obrolan */}
          {showChats && (
            <section>
              <SectionLabel title="Obrolan" />
              <div className="ios-grouped-card overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#34C759]">
                      <MessageCircle className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Tombol Enter untuk Kirim</div>
                      <div className="text-[12px] text-[#8E8E93]">Shift+Enter tetap membuat baris baru</div>
                    </div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.enterToSend}
                    onChange={(next) => updateIosPref('enterToSend', next)}
                    ariaLabel="Enter untuk kirim"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Selalu Tampilkan Jam</div>
                    <div className="text-[12px] text-[#8E8E93]">Waktu muncul di setiap gelembung pesan</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.showTimestampsAlways}
                    onChange={(next) => updateIosPref('showTimestampsAlways', next)}
                    ariaLabel="Selalu tampilkan jam"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Sembunyikan Obrolan Diarsipkan</div>
                    <div className="text-[12px] text-[#8E8E93]">Tetap di tab Arsip meski ada pesan baru</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.keepArchivedHidden}
                    onChange={(next) => updateIosPref('keepArchivedHidden', next)}
                    ariaLabel="Sembunyikan obrolan diarsipkan"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Simpan Media Otomatis</div>
                    <div className="text-[12px] text-[#8E8E93]">Tandai preferensi unduh media ke perangkat</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.saveMediaAuto}
                    onChange={(next) => updateIosPref('saveMediaAuto', next)}
                    ariaLabel="Simpan media otomatis"
                  />
                </div>

                <RowDivider />

                <button
                  type="button"
                  onClick={() => void handleExportBackup()}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#007AFF]">
                      <Download className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Ekspor Cadangan Obrolan</div>
                      <div className="text-[12px] text-[#8E8E93]">Unduh seluruh riwayat dalam format JSON</div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#C7C7CC] dark:text-[#636366]" />
                </button>
              </div>
            </section>
          )}

          {/* 4. Notifikasi & Suara */}
          {showNotifications && (
            <section>
              <SectionLabel title="Notifikasi & Suara" />
              <div className="ios-grouped-card overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#FF3B30]">
                      <Bell className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Suara Notifikasi Pesan</div>
                      <div className="text-[12px] text-[#8E8E93]">Putar nada saat pesan baru masuk</div>
                    </div>
                  </div>
                  <IosToggle
                    checked={soundPrefs.enabled}
                    onChange={(next) => updateSoundPref('enabled', next)}
                    ariaLabel="Suara notifikasi pesan"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Jangan Ganggu (DND)</div>
                    <div className="text-[12px] text-[#8E8E93]">Senyapkan sementara suara dan notifikasi desktop</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.doNotDisturb}
                    onChange={(next) => updateIosPref('doNotDisturb', next, next ? 'Mode Jangan Ganggu aktif.' : 'Jangan Ganggu dimatikan.')}
                    ariaLabel="Jangan ganggu"
                  />
                </div>

                <RowDivider />

                <div className="px-4 py-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[14px] font-semibold text-[#000000] dark:text-white">
                        {t('settings.soundEffectsTitle')}
                      </div>
                      <div className="text-[11px] text-[#8E8E93]">
                        {SOUND_TONE_OPTIONS.length} {t('settings.soundEffectsSubtitle')}
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1.5 text-[12px] font-mono tabular-nums text-[#8E8E93] shrink-0">
                      {soundPrefs.volume === 0 ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
                      {Math.round(soundPrefs.volume * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={Math.round(soundPrefs.volume * 100)}
                    onChange={(e) => updateSoundPref('volume', Number(e.target.value) / 100)}
                    aria-label="Volume notifikasi"
                    className="w-full ios-range cursor-pointer"
                  />

                  {/* iOS Segmented Category Filter */}
                  <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
                    {SOUND_CATEGORIES.map((cat) => {
                      const selected = soundCategory === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setSoundCategory(cat)}
                          className={`h-7 shrink-0 rounded-full px-2.5 sm:px-3 text-[11.5px] sm:text-[12px] font-medium transition-all cursor-pointer ${
                            selected
                              ? 'ios-accent-bg text-white shadow-xs'
                              : 'bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5] hover:bg-[#767680]/20'
                          }`}
                        >
                          {t(`sound.cat.${cat}` as TranslationKey)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-1">
                    {filterSoundTones(soundCategory).map((t) => {
                      const active = soundPrefs.tone === t.key;
                      const isPlaying = previewingTone === t.key;
                      return (
                        <div
                          key={t.key}
                          className={`flex items-center justify-between gap-2 rounded-[12px] px-2.5 py-2 transition-colors ${
                            active
                              ? 'ios-accent-soft ring-1 ring-[var(--ios-accent)]/25'
                              : 'hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => {
                              updateSoundPref('tone', t.key);
                              triggerTonePreview(t.key);
                            }}
                            className="flex flex-1 items-center gap-2.5 text-left cursor-pointer min-w-0"
                          >
                            <Check
                              className={`h-4 w-4 shrink-0 transition-opacity ${
                                active ? 'ios-accent-text opacity-100' : 'opacity-0'
                              }`}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`text-[14px] font-medium truncate ${active ? 'ios-accent-text font-semibold' : 'text-[#000000] dark:text-white'}`}>
                                  {t.label}
                                </span>
                                <span className="shrink-0 rounded-full bg-black/[0.05] dark:bg-white/[0.08] px-1.5 py-0.2 text-[10px] font-medium text-[#6D6D72] dark:text-[#AEAEB2]">
                                  {t.category}
                                </span>
                                <span className="shrink-0 text-[10px] font-mono tabular-nums text-[#8E8E93]">
                                  {t.durationLabel}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#8E8E93] truncate">{t.desc}</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => triggerTonePreview(t.key)}
                            aria-label={`Putar pratinjau ${t.label}`}
                            className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full cursor-pointer transition-all active:scale-90 ${
                              isPlaying
                                ? 'ios-accent-bg text-white shadow-sm'
                                : 'bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text hover:opacity-80'
                            }`}
                          >
                            {isPlaying ? (
                              <span className="inline-flex items-end gap-[2px] h-3" aria-hidden="true">
                                <span className="w-[2.5px] h-3 rounded-full bg-current animate-ios-eq-bar" />
                                <span className="w-[2.5px] h-2.5 rounded-full bg-current animate-ios-eq-bar [animation-delay:120ms]" />
                                <span className="w-[2.5px] h-3 rounded-full bg-current animate-ios-eq-bar [animation-delay:240ms]" />
                              </span>
                            ) : (
                              <Play className="h-3.5 w-3.5 fill-current" />
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Bunyi &ldquo;Pop&rdquo; Saat Mengirim</div>
                    <div className="text-[12px] text-[#8E8E93]">Umpan balik suara lembut ketika pesan terkirim</div>
                  </div>
                  <IosToggle
                    checked={soundPrefs.playSentPop}
                    onChange={(next) => updateSoundPref('playSentPop', next)}
                    ariaLabel="Bunyi saat mengirim"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Getar Haptik</div>
                    <div className="text-[12px] text-[#8E8E93]">Getaran halus saat tekan lama pesan (perangkat didukung)</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.hapticsEnabled}
                    onChange={(next) => updateIosPref('hapticsEnabled', next)}
                    ariaLabel="Getar haptik"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Tampilkan Pratinjau Pesan</div>
                    <div className="text-[12px] text-[#8E8E93]">Munculkan isi pesan pada notifikasi browser</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.notificationPreview}
                    onChange={(next) => updateIosPref('notificationPreview', next)}
                    ariaLabel="Pratinjau notifikasi"
                  />
                </div>

                <RowDivider />

                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Notifikasi Browser</div>
                    <div className="text-[12px] text-[#8E8E93]">
                      Status:{' '}
                      {notifPermission === 'granted'
                        ? 'Diizinkan'
                        : notifPermission === 'denied'
                          ? 'Diblokir browser'
                          : notifPermission === 'unsupported'
                            ? 'Tidak didukung'
                            : 'Belum diminta'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {notifPermission === 'granted' ? (
                      <>
                        <button
                          type="button"
                          onClick={handleTestNotification}
                          className="h-8 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] px-3 text-[12px] font-medium ios-accent-text cursor-pointer"
                        >
                          Tes Notifikasi
                        </button>
                        <IosToggle
                          checked={soundPrefs.browserNotifications}
                          onChange={(next) => updateSoundPref('browserNotifications', next)}
                          ariaLabel="Notifikasi browser"
                        />
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() => void handleRequestBrowserNotif()}
                        disabled={notifPermission === 'unsupported'}
                        className="h-8 rounded-full ios-accent-bg px-3.5 text-[12px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                      >
                        Minta Izin
                      </button>
                    )}
                  </div>
                </div>

                <RowDivider />

                <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-2">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Nada Dering Panggilan</div>
                    <div className="text-[12px] text-[#8E8E93]">Pratinjau dengan tombol putar</div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <select
                      value={iosPrefs.callRingtone}
                      onChange={(e) => {
                        const val = e.target.value as IosClientPreferences['callRingtone'];
                        updateIosPref('callRingtone', val);
                      }}
                      className="h-8 rounded-[8px] bg-[#767680]/12 dark:bg-[#2C2C2E] px-2.5 text-[13px] text-[#000000] dark:text-white focus:outline-none"
                    >
                      {RINGTONE_OPTIONS.map((r) => (
                        <option key={r.key} value={r.key}>{r.label}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => {
                        const match = RINGTONE_OPTIONS.find((r) => r.key === iosPrefs.callRingtone);
                        if (match && match.key !== 'silent') {
                          playPreviewTone(match.previewTone, soundPrefs.volume || 0.65);
                        } else {
                          notify('Mode senyap dipilih.');
                        }
                      }}
                      aria-label="Putar nada dering"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-black/[0.05] dark:bg-white/[0.1] ios-accent-text cursor-pointer"
                    >
                      <Play className="h-3.5 w-3.5 fill-current" />
                    </button>
                  </div>
                </div>
              </div>
            </section>
          )}

          {/* 5. Suara & Panggilan */}
          {showCalls && (
            <section>
              <SectionLabel title="Suara & Panggilan" />
              <div className="ios-grouped-card overflow-hidden">
                <button
                  type="button"
                  onClick={onOpenAudioSettings}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#34C759]">
                      <Mic className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Mikrofon & Speaker</div>
                      <div className="text-[12px] text-[#8E8E93]">Pilih perangkat input dan output audio panggilan</div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 text-[#C7C7CC] dark:text-[#636366]" />
                </button>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Peredam Gema (Echo Cancellation)</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.autoEchoCancel}
                    onChange={(next) => updateIosPref('autoEchoCancel', next)}
                    ariaLabel="Peredam gema"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Peredam Kebisingan</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.autoNoiseSuppress}
                    onChange={(next) => updateIosPref('autoNoiseSuppress', next)}
                    ariaLabel="Peredam kebisingan"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Otomatisasi Volume Mikrofon</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.autoGainControl}
                    onChange={(next) => updateIosPref('autoGainControl', next)}
                    ariaLabel="Otomatisasi volume mikrofon"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Gunakan Data Lebih Sedikit</div>
                    <div className="text-[12px] text-[#8E8E93]">Hemat kuota saat panggilan suara berlangsung</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.lowDataCalls}
                    onChange={(next) => updateIosPref('lowDataCalls', next)}
                    ariaLabel="Hemat data panggilan"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 6. Privasi & Keamanan */}
          {showPrivacy && (
            <section>
              <SectionLabel title="Privasi & Keamanan" />
              <div className="ios-grouped-card overflow-hidden">
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#007AFF]">
                      <Shield className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Laporan Dibaca (Centang Ganda)</div>
                      <div className="text-[12px] text-[#8E8E93]">Tampilkan status dibaca pada gelembung pesan</div>
                    </div>
                  </div>
                  <IosToggle
                    checked={settings.readReceipts}
                    onChange={(next) => void patchSettings({ readReceipts: next })}
                    ariaLabel="Laporan dibaca"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Indikator Sedang Mengetik</div>
                    <div className="text-[12px] text-[#8E8E93]">Tampilkan status mengetik ke lawan bicara</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.showTypingIndicator}
                    onChange={(next) => updateIosPref('showTypingIndicator', next)}
                    ariaLabel="Indikator sedang mengetik"
                  />
                </div>

                <RowDivider />

                {/* Visibilities */}
                <div className="px-4 py-3 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pl-0 sm:pl-[41px]">
                    {(
                      [
                        { key: 'lastSeenVisibility', label: 'Terakhir Dilihat' },
                        { key: 'onlineVisibility', label: 'Status Online' },
                        { key: 'photoVisibility', label: 'Foto Profil' },
                        { key: 'aboutVisibility', label: 'Info Akun' },
                      ] as const
                    ).map((item) => (
                      <div key={item.key} className="flex items-center justify-between gap-2">
                        <span className="text-[13px] text-[#3C3C43] dark:text-[#EBEBF5]">{item.label}</span>
                        <select
                          value={settings[item.key]}
                          onChange={(e) => void patchSettings({ [item.key]: e.target.value })}
                          className="h-8 rounded-[8px] bg-[#767680]/12 dark:bg-[#2C2C2E] px-2 text-[12px] text-[#000000] dark:text-white focus:outline-none"
                        >
                          <option value="everyone">Semua</option>
                          <option value="contacts">Kontak</option>
                          <option value="nobody">Tidak Ada</option>
                        </select>
                      </div>
                    ))}
                  </div>
                </div>

                <RowDivider />

                {/* PIN Kunci Aplikasi & 2FA */}
                <div className="px-4 py-3.5 space-y-3.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <IosIconTile bg="bg-[#FF9500]">
                        <Lock className="h-4 w-4" />
                      </IosIconTile>
                      <div>
                        <div className="text-[15px] text-[#000000] dark:text-white">Kunci Aplikasi & PIN</div>
                        <div className="text-[12px] text-[#8E8E93]">
                          PIN disimpan aman dengan hash <code>scrypt</code>
                        </div>
                      </div>
                    </div>
                    {hasChatLockPin && (
                      <button
                        type="button"
                        onClick={onLockNow}
                        className="h-8 rounded-full ios-accent-soft px-3 text-[12px] font-semibold ios-accent-text cursor-pointer"
                      >
                        Kunci Sekarang
                      </button>
                    )}
                  </div>

                  <div className="rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E]/70 px-3 py-2 text-[12px] text-[#3C3C43] dark:text-[#EBEBF5] leading-relaxed">
                    <strong>Transparansi Enkripsi:</strong> Transport pesan diamankan dengan <strong>HTTPS/WSS</strong> dan PIN di-hash dengan <code>scrypt</code>. Belum menggunakan enkripsi ujung-ke-ujung (E2EE) Signal di database.
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] font-medium text-[#3C3C43] dark:text-[#EBEBF5]">
                        <span>PIN Kunci Chat</span>
                        <span className={hasChatLockPin ? 'text-[#34C759]' : 'text-[#8E8E93]'}>
                          {hasChatLockPin ? 'Aktif' : 'Belum diatur'}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={pinInput}
                          onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="6 digit PIN"
                          className="flex-1 h-9 rounded-[9px] border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] px-3 text-[13px] font-mono text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
                        />
                        <button
                          type="button"
                          disabled={pinInput.length !== 6}
                          onClick={() => void handleSavePin('chatLock', pinInput)}
                          className="h-9 rounded-[9px] ios-accent-bg px-3 text-[12px] font-semibold text-white disabled:opacity-45 cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                      {hasChatLockPin && (
                        <button
                          type="button"
                          onClick={() => void handleSavePin('chatLock', '', true)}
                          className="text-[11px] text-[#FF3B30] hover:underline cursor-pointer"
                        >
                          Hapus PIN Kunci Chat
                        </button>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[12px] font-medium text-[#3C3C43] dark:text-[#EBEBF5]">
                        <span>Verifikasi Dua Langkah</span>
                        <span className={hasTwoFactorPin ? 'text-[#34C759]' : 'text-[#8E8E93]'}>
                          {hasTwoFactorPin ? 'Aktif' : 'Belum diatur'}
                        </span>
                      </div>
                      <div className="flex gap-2">
                        <input
                          type="password"
                          inputMode="numeric"
                          maxLength={6}
                          value={twoFaInput}
                          onChange={(e) => setTwoFaInput(e.target.value.replace(/\D/g, ''))}
                          placeholder="6 digit PIN"
                          className="flex-1 h-9 rounded-[9px] border border-black/10 dark:border-white/10 bg-white dark:bg-[#1C1C1E] px-3 text-[13px] font-mono text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
                        />
                        <button
                          type="button"
                          disabled={twoFaInput.length !== 6}
                          onClick={() => void handleSavePin('twoFactor', twoFaInput)}
                          className="h-9 rounded-[9px] ios-accent-bg px-3 text-[12px] font-semibold text-white disabled:opacity-45 cursor-pointer"
                        >
                          Simpan
                        </button>
                      </div>
                      {hasTwoFactorPin && (
                        <button
                          type="button"
                          onClick={() => void handleSavePin('twoFactor', '', true)}
                          className="text-[11px] text-[#FF3B30] hover:underline cursor-pointer"
                        >
                          Nonaktifkan 2FA
                        </button>
                      )}
                    </div>
                  </div>

                  {hasChatLockPin && (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#C6C6C8]/45 dark:border-[#38383A] pt-3">
                      <div>
                        <div className="text-[14px] text-[#000000] dark:text-white">Kunci Otomatis Aplikasi</div>
                        <div className="text-[12px] text-[#8E8E93]">Minta PIN 6 digit saat membuka kembali Obrol</div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <select
                          value={iosPrefs.appLockMinutes}
                          onChange={(e) => updateIosPref('appLockMinutes', Number(e.target.value))}
                          className="h-8 rounded-[8px] bg-[#767680]/12 dark:bg-[#2C2C2E] px-2 text-[12px] text-[#000000] dark:text-white focus:outline-none"
                        >
                          {LOCK_TIMEOUT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>{opt.label}</option>
                          ))}
                        </select>
                        <IosToggle
                          checked={iosPrefs.appLockEnabled}
                          onChange={(next) => updateIosPref('appLockEnabled', next)}
                          ariaLabel="Aktifkan kunci otomatis"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <RowDivider />

                {/* AI Consent */}
                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#AF52DE]">
                      <Sparkles className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Asisten AI (Opsional)</div>
                      <div className="text-[12px] text-[#8E8E93]">Bantu menulis & merangkum chat pilihan Anda</div>
                    </div>
                  </div>
                  <IosToggle
                    checked={settings.aiConsent}
                    onChange={(next) => void patchSettings({ aiConsent: next })}
                    ariaLabel="Asisten AI"
                  />
                </div>

                {blocked.length > 0 && (
                  <>
                    <RowDivider />
                    <div className="px-4 py-3 space-y-2">
                      <div className="text-[13px] font-semibold text-[#000000] dark:text-white">
                        Kontak Diblokir ({blocked.length})
                      </div>
                      {blocked.map((b) => (
                        <div key={b.id} className="flex items-center justify-between text-[13px]">
                          <span className="text-[#3C3C43] dark:text-[#EBEBF5]">{b.displayName}</span>
                          <button
                            type="button"
                            onClick={async () => {
                              const res = await authFetch(`/api/blocks/${b.id}`, { method: 'DELETE' });
                              if (res.ok) {
                                setBlocked(((await res.json()) as { blockedUsers: typeof blocked }).blockedUsers);
                                notify(`${b.displayName} dibuka blokirnya.`);
                              }
                            }}
                            className="ios-accent-text font-medium hover:underline cursor-pointer"
                          >
                            Buka Blokir
                          </button>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {/* 7. Penyimpanan & Data */}
          {showStorage && (
            <section>
              <SectionLabel title="Penyimpanan & Data" />
              <div className="ios-grouped-card overflow-hidden">
                <div className="px-4 py-3.5 space-y-3">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#8E8E93]">
                      <Database className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Ringkasan Penggunaan</div>
                      <div className="text-[12px] text-[#8E8E93]">Data tersimpan di server & cache draft lokal</div>
                    </div>
                  </div>
                  {storage && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                      <div className="rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-2.5">
                        <div className="text-[16px] font-semibold font-mono text-[#000000] dark:text-white">
                          {storage.messageCount}
                        </div>
                        <div className="text-[11px] text-[#8E8E93]">Pesan</div>
                      </div>
                      <div className="rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-2.5">
                        <div className="text-[16px] font-semibold font-mono text-[#000000] dark:text-white">
                          {storage.roomCount}
                        </div>
                        <div className="text-[11px] text-[#8E8E93]">Obrolan</div>
                      </div>
                      <div className="rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-2.5">
                        <div className="text-[16px] font-semibold font-mono text-[#000000] dark:text-white">
                          {storage.attachmentCount}
                        </div>
                        <div className="text-[11px] text-[#8E8E93]">Lampiran</div>
                      </div>
                      <div className="rounded-[10px] bg-[#F2F2F7] dark:bg-[#2C2C2E] p-2.5">
                        <div className="text-[16px] font-semibold font-mono text-[#000000] dark:text-white">
                          {formatFileSize(storage.totalAttachmentBytes)}
                        </div>
                        <div className="text-[11px] text-[#8E8E93]">Media</div>
                      </div>
                    </div>
                  )}
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#32ADE6]">
                      <Wifi className="h-4 w-4" />
                    </IosIconTile>
                    <span className="text-[15px] text-[#000000] dark:text-white">Unduh Otomatis via Wi-Fi</span>
                  </div>
                  <IosToggle
                    checked={iosPrefs.autoDownloadWifi}
                    onChange={(next) => updateIosPref('autoDownloadWifi', next)}
                    ariaLabel="Unduh otomatis Wi-Fi"
                  />
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Unduh Otomatis via Seluler</div>
                  </div>
                  <IosToggle
                    checked={iosPrefs.autoDownloadCellular}
                    onChange={(next) => updateIosPref('autoDownloadCellular', next)}
                    ariaLabel="Unduh otomatis seluler"
                  />
                </div>

                <RowDivider />

                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="pl-[41px]">
                    <div className="text-[15px] text-[#000000] dark:text-white">Cache Lokal Browser</div>
                    <div className="text-[12px] text-[#8E8E93]">
                      Estimasi penyimpanan: {formatFileSize(localCacheBytes)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClearDraftCache}
                    className="h-8 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] px-3.5 text-[12px] font-medium ios-accent-text hover:opacity-80 cursor-pointer"
                  >
                    Bersihkan Cache Draft
                  </button>
                </div>
              </div>
            </section>
          )}

          {/* 8. Perangkat Tertaut */}
          {showDevices && (
            <section>
              <SectionLabel title={`Perangkat Tertaut (${sessions.length})`} />
              <div className="ios-grouped-card overflow-hidden">
                {sessions.map((s, idx) => (
                  <div key={s.sessionId}>
                    {idx > 0 && <RowDivider />}
                    <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                      <div className="flex items-center gap-3 min-w-0">
                        <IosIconTile bg={s.isCurrent ? 'bg-[#34C759]' : 'bg-[#636366]'}>
                          <Laptop className="h-4 w-4" />
                        </IosIconTile>
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium text-[#000000] dark:text-white truncate">
                            {s.deviceLabel}{' '}
                            {s.isCurrent && (
                              <span className="text-[12px] text-[#34C759] font-normal">· Perangkat ini</span>
                            )}
                          </div>
                          <div className="text-[12px] text-[#8E8E93]">
                            Aktif {formatRoomTimestamp(s.lastActiveAt)}
                          </div>
                        </div>
                      </div>
                      {!s.isCurrent && (
                        <button
                          type="button"
                          onClick={() => void handleRevokeSession(s.sessionId)}
                          className="shrink-0 text-[13px] font-medium text-[#FF3B30] hover:underline cursor-pointer"
                        >
                          Putuskan
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* 9. Bantuan & Tentang */}
          {showHelp && (
            <section>
              <SectionLabel title="Bantuan & Tentang" />
              <div className="ios-grouped-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShortcutsExpanded((v) => !v)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-black/[0.025] dark:hover:bg-white/[0.04] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#5AC8FA]">
                      <Keyboard className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] text-[#000000] dark:text-white">Panduan Aksi & Pintasan</div>
                      <div className="text-[12px] text-[#8E8E93]">Tekan lama pesan, edit, hapus, pilih banyak</div>
                    </div>
                  </div>
                  <ChevronDown
                    className={`h-4 w-4 text-[#C7C7CC] transition-transform duration-200 ${
                      shortcutsExpanded ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {shortcutsExpanded && (
                  <div className="border-t border-[#C6C6C8]/45 dark:border-[#38383A] bg-[#F9F9FB] dark:bg-[#141416] px-4 py-3 text-[13px] text-[#3C3C43] dark:text-[#EBEBF5] space-y-2">
                    <div className="flex justify-between gap-3">
                      <span>Buka menu reaksi, edit & hapus</span>
                      <span className="font-mono text-[12px] text-[#8E8E93]">Tekan lama / Klik kanan / ⋯</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Pilih banyak pesan sekaligus</span>
                      <span className="font-mono text-[12px] text-[#8E8E93]">Menu → Pilih Pesan</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Baris baru di kotak pesan</span>
                      <span className="font-mono text-[12px] text-[#8E8E93]">Shift + Enter</span>
                    </div>
                    <div className="flex justify-between gap-3">
                      <span>Tutup menu konteks / modal</span>
                      <span className="font-mono text-[12px] text-[#8E8E93]">Esc</span>
                    </div>
                  </div>
                )}

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#007AFF]">
                      <HelpCircle className="h-4 w-4" />
                    </IosIconTile>
                    <span className="text-[15px] text-[#000000] dark:text-white">Versi Aplikasi</span>
                  </div>
                  <span className="text-[13px] text-[#8E8E93]">Obrol · Tema iPhone 2026</span>
                </div>

                <RowDivider />

                <div className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#5856D6]">
                      <SlidersHorizontal className="h-4 w-4" />
                    </IosIconTile>
                    <span className="text-[15px] text-[#000000] dark:text-white">Aksen Aktif</span>
                  </div>
                  <span className="text-[13px] text-[#8E8E93]">{activeAccent.label}</span>
                </div>
              </div>
            </section>
          )}

          {/* 10. Danger Zone */}
          {showDanger && (
            <section>
              <SectionLabel title="Zona Berbahaya" />
              <div className="ios-grouped-card overflow-hidden">
                <button
                  type="button"
                  onClick={() => setDeleteOpen((o) => !o)}
                  className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-[#FF3B30]/[0.04] cursor-pointer"
                >
                  <div className="flex items-center gap-3">
                    <IosIconTile bg="bg-[#FF3B30]">
                      <ShieldAlert className="h-4 w-4" />
                    </IosIconTile>
                    <div>
                      <div className="text-[15px] font-medium text-[#FF3B30]">Hapus Akun Permanen</div>
                      <div className="text-[12px] text-[#8E8E93]">Menghapus akun & seluruh data pribadi Anda</div>
                    </div>
                  </div>
                  <Trash2 className="h-4 w-4 text-[#FF3B30]" />
                </button>
                {deleteOpen && (
                  <div className="border-t border-[#FF3B30]/20 bg-[#FF3B30]/[0.04] px-4 py-3.5 space-y-2.5">
                    <p className="text-[12px] text-[#FF3B30]">
                      Ketik <strong>HAPUS</strong> untuk mengonfirmasi penghapusan akun secara permanen.
                    </p>
                    <div className="flex gap-2">
                      <input
                        value={deleteConfirmText}
                        onChange={(e) => setDeleteConfirmText(e.target.value)}
                        placeholder="HAPUS"
                        className="flex-1 h-9 rounded-[9px] border border-[#FF3B30]/35 bg-white dark:bg-[#1C1C1E] px-3 text-[13px] text-[#000000] dark:text-white focus:outline-none"
                      />
                      <button
                        type="button"
                        disabled={deleteConfirmText.trim().toUpperCase() !== 'HAPUS'}
                        onClick={() => void handleDeleteAccount()}
                        className="h-9 rounded-[9px] bg-[#FF3B30] px-4 text-[13px] font-semibold text-white disabled:opacity-40 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
