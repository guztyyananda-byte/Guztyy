export type AppLanguage = 'id' | 'en';

export interface LanguageOption {
  key: AppLanguage;
  label: string;
  regionLabel: string;
  flag: string;
  desc: string;
}

export const LANGUAGE_STORAGE_KEY = 'obrol_language_v1';

export const DEFAULT_LANGUAGE: AppLanguage = 'id';

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  {
    key: 'id',
    label: 'Bahasa Indonesia',
    regionLabel: 'Indonesia',
    flag: '🇮🇩',
    desc: 'Gunakan Bahasa Indonesia di seluruh antarmuka',
  },
  {
    key: 'en',
    label: 'English',
    regionLabel: 'International',
    flag: '🇺🇸',
    desc: 'Use English across the app interface',
  },
];

export function isValidLanguage(value: unknown): value is AppLanguage {
  return value === 'id' || value === 'en';
}

export function loadAppLanguage(): AppLanguage {
  if (typeof window === 'undefined') return DEFAULT_LANGUAGE;
  try {
    const saved = window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isValidLanguage(saved) ? saved : DEFAULT_LANGUAGE;
  } catch {
    return DEFAULT_LANGUAGE;
  }
}

export function saveAppLanguage(lang: AppLanguage): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LANGUAGE_STORAGE_KEY, lang);
  } catch {
    // Ignore storage quota errors
  }
}

export function applyLanguageToDom(lang: AppLanguage): void {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = lang;
}

const ID_DICT = {
  // App & common
  'app.loading': 'Memuat Obrol...',
  'common.search': 'Cari',
  'common.cancel': 'Batal',
  'common.close': 'Tutup',
  'common.save': 'Simpan',
  'common.all': 'Semua',

  // Navigation tabs
  'nav.chats': 'Obrolan',
  'nav.updates': 'Pembaruan',
  'nav.location': 'Lokasi',
  'nav.communities': 'Komunitas',
  'nav.calls': 'Panggilan',
  'nav.settings': 'Pengaturan',
  'nav.mainAria': 'Navigasi utama',
  'nav.bottomAria': 'Navigasi bawah',

  // Auth screen
  'auth.title': 'Masuk ke ruang obrolan',
  'auth.subtitle': 'Pilih akun Google atau verifikasi nomor telepon lewat kode SMS.',
  'auth.googleBtn': 'Lanjutkan dengan Google',
  'auth.orPhone': 'atau masuk dengan nomor telepon',
  'auth.phoneLabel': 'Nomor Telepon',
  'auth.nameLabel': 'Nama Tampilan',
  'auth.optional': '(opsional)',
  'auth.sendOtp': 'Kirim Kode SMS',
  'auth.sendingOtp': 'Mengirim kode SMS...',

  // Chat workspace
  'chat.emptyTitle': 'Pilih ruang obrolan',
  'chat.emptySubtitle': 'Pilih salah satu ruang di sebelah kiri atau buat ruang baru untuk mulai berkomunikasi.',
  'chat.composerPlaceholder': 'iMessage · Tulis pesan...',
  'chat.quickReact': 'Reaksi emoji kilat',

  // Settings view
  'settings.title': 'Pengaturan',
  'settings.loading': 'Memuat Pengaturan...',
  'settings.searchPlaceholder': 'Cari pengaturan (bahasa, tema, suara...)',
  'settings.searchAria': 'Cari pengaturan',
  'settings.sectionLanguage': 'Bahasa & Wilayah',
  'settings.languageTitle': 'Bahasa Aplikasi',
  'settings.languageSubtitle': 'Preferensi disimpan secara lokal di perangkat ini',
  'settings.languageSavedId': 'Bahasa diubah ke Bahasa Indonesia.',
  'settings.languageSavedEn': 'Language changed to English.',
  'settings.sectionAppearance': 'Tampilan & Tema iPhone',
  'settings.themeMode': 'Mode Tampilan',
  'settings.themeModeSubtitle': 'Pilih Terang, Gelap OLED, atau ikuti sistem',
  'settings.themeLight': 'Terang',
  'settings.themeDark': 'Gelap OLED',
  'settings.themeSystem': 'Sistem',
  'settings.accentColor': 'Warna Aksen',
  'settings.sectionChats': 'Obrolan',
  'settings.sectionNotifications': 'Notifikasi & Suara',
  'settings.notifSoundTitle': 'Suara Notifikasi Pesan',
  'settings.notifSoundSubtitle': 'Putar nada saat pesan baru masuk',
  'settings.dndTitle': 'Jangan Ganggu (DND)',
  'settings.dndSubtitle': 'Senyapkan sementara suara dan notifikasi desktop',
  'settings.soundEffectsTitle': 'Efek Suara Pesan Masuk',
  'settings.soundEffectsSubtitle': 'nada unik bergaya iOS · ketuk untuk memilih & pratinjau',
  'settings.sectionCalls': 'Suara & Panggilan',
  'settings.sectionPrivacy': 'Privasi & Keamanan',
  'settings.sectionStorage': 'Penyimpanan & Data',
  'settings.sectionDevices': 'Perangkat Tertaut & Sesi',
  'settings.sectionHelp': 'Bantuan & Pintasan',
  'settings.starredMessages': 'Pesan Berbintang',
  'settings.logout': 'Keluar dari Akun',
  'settings.localSavedNote': 'Disimpan lokal di perangkat Anda',

  // Updates view
  'updates.title': 'Pembaruan',
  'updates.subtitle': 'Status 24 jam, YouTube Shorts & saluran siaran',
  'updates.statusTab': 'Status',
  'updates.shortsTab': 'Shorts',
  'updates.channelsTab': 'Saluran',

  // Location view
  'location.title': 'Lokasi',
  'location.subtitle': 'Cek lokasi Anda & teman yang membagikan lokasinya secara real-time',
  'location.scanRadar': 'Pindai Radar',
  'location.checkMyLocation': 'Cek Lokasi Saya',
  'location.updateGps': 'Perbarui GPS',

  // Sound categories
  'sound.cat.Semua': 'Semua',
  'sound.cat.Klasik': 'Klasik',
  'sound.cat.Modern': 'Modern',
  'sound.cat.Alami': 'Alami',
  'sound.cat.Minimal': 'Minimal',
} as const;

export type TranslationKey = keyof typeof ID_DICT;

const EN_DICT: Record<TranslationKey, string> = {
  // App & common
  'app.loading': 'Loading Obrol...',
  'common.search': 'Search',
  'common.cancel': 'Cancel',
  'common.close': 'Close',
  'common.save': 'Save',
  'common.all': 'All',

  // Navigation tabs
  'nav.chats': 'Chats',
  'nav.updates': 'Updates',
  'nav.location': 'Location',
  'nav.communities': 'Communities',
  'nav.calls': 'Calls',
  'nav.settings': 'Settings',
  'nav.mainAria': 'Main navigation',
  'nav.bottomAria': 'Bottom navigation',

  // Auth screen
  'auth.title': 'Sign in to chat',
  'auth.subtitle': 'Continue with Google or verify your phone number via SMS code.',
  'auth.googleBtn': 'Continue with Google',
  'auth.orPhone': 'or sign in with phone number',
  'auth.phoneLabel': 'Phone Number',
  'auth.nameLabel': 'Display Name',
  'auth.optional': '(optional)',
  'auth.sendOtp': 'Send SMS Code',
  'auth.sendingOtp': 'Sending SMS code...',

  // Chat workspace
  'chat.emptyTitle': 'Select a conversation',
  'chat.emptySubtitle': 'Choose a room on the left or create a new one to start chatting.',
  'chat.composerPlaceholder': 'iMessage · Type a message...',
  'chat.quickReact': 'Quick emoji reaction',

  // Settings view
  'settings.title': 'Settings',
  'settings.loading': 'Loading Settings...',
  'settings.searchPlaceholder': 'Search settings (language, theme...)',
  'settings.searchAria': 'Search settings',
  'settings.sectionLanguage': 'Language & Region',
  'settings.languageTitle': 'App Language',
  'settings.languageSubtitle': 'Preference is saved locally on this device',
  'settings.languageSavedId': 'Bahasa diubah ke Bahasa Indonesia.',
  'settings.languageSavedEn': 'Language changed to English.',
  'settings.sectionAppearance': 'Appearance & iPhone Theme',
  'settings.themeMode': 'Display Mode',
  'settings.themeModeSubtitle': 'Choose Light, OLED Dark, or match system',
  'settings.themeLight': 'Light',
  'settings.themeDark': 'OLED Dark',
  'settings.themeSystem': 'System',
  'settings.accentColor': 'Accent Color',
  'settings.sectionChats': 'Chats',
  'settings.sectionNotifications': 'Notifications & Sound',
  'settings.notifSoundTitle': 'Message Notification Sound',
  'settings.notifSoundSubtitle': 'Play a tone when a new message arrives',
  'settings.dndTitle': 'Do Not Disturb (DND)',
  'settings.dndSubtitle': 'Temporarily silence sounds and desktop alerts',
  'settings.soundEffectsTitle': 'Incoming Message Sound Effects',
  'settings.soundEffectsSubtitle': 'unique iOS-style tones · tap to select & preview',
  'settings.sectionCalls': 'Audio & Calls',
  'settings.sectionPrivacy': 'Privacy & Security',
  'settings.sectionStorage': 'Storage & Data',
  'settings.sectionDevices': 'Linked Devices & Sessions',
  'settings.sectionHelp': 'Help & Shortcuts',
  'settings.starredMessages': 'Starred Messages',
  'settings.logout': 'Sign Out',
  'settings.localSavedNote': 'Saved locally on your device',

  // Updates view
  'updates.title': 'Updates',
  'updates.subtitle': '24-hour statuses, YouTube Shorts & broadcast channels',
  'updates.statusTab': 'Status',
  'updates.shortsTab': 'Shorts',
  'updates.channelsTab': 'Channels',

  // Location view
  'location.title': 'Location',
  'location.subtitle': 'Check your location & friends sharing theirs in real time',
  'location.scanRadar': 'Scan Radar',
  'location.checkMyLocation': 'Check My Location',
  'location.updateGps': 'Update GPS',

  // Sound categories
  'sound.cat.Semua': 'All',
  'sound.cat.Klasik': 'Classic',
  'sound.cat.Modern': 'Modern',
  'sound.cat.Alami': 'Nature',
  'sound.cat.Minimal': 'Minimal',
};

export const TRANSLATIONS: Record<AppLanguage, Record<TranslationKey, string>> = {
  id: ID_DICT,
  en: EN_DICT,
};

export function translate(lang: AppLanguage, key: TranslationKey): string {
  return TRANSLATIONS[lang]?.[key] ?? ID_DICT[key];
}
