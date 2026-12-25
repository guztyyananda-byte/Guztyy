import { useEffect, useRef, useState } from 'react';
import { Bell, Play, Volume2, VolumeX } from 'lucide-react';
import {
  getNotificationPermission,
  requestBrowserNotificationPermission,
} from '../utils/notifications';
import {
  SOUND_TONE_OPTIONS,
  playIncomingSound,
  type SoundPreferences,
  type SoundTone,
} from '../utils/sound';
import { IosToggle } from './IosToggle';

interface SoundMenuProps {
  prefs: SoundPreferences;
  onChange: (next: SoundPreferences) => void;
  onClose: () => void;
}

export function SoundMenu({ prefs, onChange, onClose }: SoundMenuProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [notifPerm, setNotifPerm] = useState(() => getNotificationPermission());
  const [previewingTone, setPreviewingTone] = useState<SoundTone | null>(null);
  const previewTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-sound-menu-trigger="true"]')) return;
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, [onClose]);

  const handleToggleBrowserNotif = async (next: boolean) => {
    if (next) {
      const perm = await requestBrowserNotificationPermission();
      setNotifPerm(perm);
      if (perm === 'granted') {
        onChange({ ...prefs, browserNotifications: true });
      }
    } else {
      onChange({ ...prefs, browserNotifications: false });
    }
  };

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label="Pengaturan notifikasi dan suara"
      className="absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-[20px] border border-black/[0.08] dark:border-white/[0.12] bg-white/95 dark:bg-[#2C2C2E]/95 backdrop-blur-2xl p-4 shadow-2xl z-40 animate-popover-in"
    >
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          {prefs.enabled ? (
            <Volume2 className="h-4.5 w-4.5 ios-accent-text" aria-hidden="true" />
          ) : (
            <VolumeX className="h-4.5 w-4.5 text-[#8E8E93]" aria-hidden="true" />
          )}
          <h3 className="text-[15px] font-semibold text-black dark:text-white">
            Notifikasi Suara
          </h3>
        </div>
        <IosToggle
          checked={prefs.enabled}
          onChange={(v) => onChange({ ...prefs, enabled: v })}
          ariaLabel="Aktifkan notifikasi suara"
        />
      </div>

      <div className={`space-y-3.5 ${prefs.enabled ? 'opacity-100' : 'opacity-45 pointer-events-none'}`}>
        <div>
          <span className="block text-[12px] font-medium text-[#8E8E93] mb-1.5">
            Efek Suara Pesan ({SOUND_TONE_OPTIONS.length})
          </span>
          <div className="space-y-1 max-h-48 overflow-y-auto chat-scrollbar pr-0.5">
            {SOUND_TONE_OPTIONS.map((opt) => {
              const active = prefs.tone === opt.key;
              const isPlaying = previewingTone === opt.key;
              return (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => {
                    const next = { ...prefs, tone: opt.key };
                    onChange(next);
                    playIncomingSound(next, false);
                    setPreviewingTone(opt.key);
                    if (previewTimerRef.current) window.clearTimeout(previewTimerRef.current);
                    previewTimerRef.current = window.setTimeout(() => setPreviewingTone(null), 850);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-[11px] px-3 py-2 text-left text-[13px] transition-colors cursor-pointer ${
                    active
                      ? 'ios-accent-soft ios-accent-text font-semibold'
                      : 'hover:bg-black/[0.04] dark:hover:bg-white/[0.06] text-black dark:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{opt.label}</span>
                    <span className="text-[10px] font-normal text-[#8E8E93] shrink-0">
                      {opt.category}
                    </span>
                  </span>
                  {isPlaying ? (
                    <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-hidden="true">
                      <span className="w-[2px] h-3 rounded-full bg-current animate-ios-eq-bar" />
                      <span className="w-[2px] h-2 rounded-full bg-current animate-ios-eq-bar [animation-delay:120ms]" />
                      <span className="w-[2px] h-3 rounded-full bg-current animate-ios-eq-bar [animation-delay:240ms]" />
                    </span>
                  ) : (
                    <Play className="h-3.5 w-3.5 opacity-70 shrink-0" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="sound-volume-slider" className="text-[12px] font-medium text-[#8E8E93]">
              Volume
            </label>
            <span className="text-[12px] font-mono tabular-nums text-[#8E8E93]">
              {Math.round(prefs.volume * 100)}%
            </span>
          </div>
          <input
            id="sound-volume-slider"
            type="range"
            min={0.1}
            max={1}
            step={0.05}
            value={prefs.volume}
            onChange={(e) => onChange({ ...prefs, volume: Number(e.target.value) })}
            className="w-full accent-[#007AFF] cursor-pointer"
          />
        </div>

        <div className="flex items-center justify-between gap-2">
          <span className="text-[13px] text-black dark:text-white">
            Suara kirim pesan
          </span>
          <IosToggle
            checked={prefs.playSentPop}
            onChange={(v) => onChange({ ...prefs, playSentPop: v })}
            ariaLabel="Suara saat mengirim pesan"
          />
        </div>
      </div>

      <div className="mt-3.5 pt-3.5 border-t border-black/[0.08] dark:border-white/[0.1] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <Bell className="h-4 w-4 text-[#8E8E93] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <div className="text-[13px] font-semibold text-black dark:text-white">
              Notifikasi Browser
            </div>
            <div className="text-[11px] text-[#8E8E93] truncate">
              {notifPerm === 'unsupported'
                ? 'Tidak didukung'
                : notifPerm === 'denied'
                  ? 'Izin diblokir browser'
                  : prefs.browserNotifications && notifPerm === 'granted'
                    ? 'Aktif di latar belakang'
                    : 'Popup pesan baru'}
            </div>
          </div>
        </div>
        <IosToggle
          disabled={notifPerm === 'unsupported' || notifPerm === 'denied'}
          checked={prefs.browserNotifications && notifPerm === 'granted'}
          onChange={(v) => void handleToggleBrowserNotif(v)}
          ariaLabel="Aktifkan notifikasi browser"
        />
      </div>
    </div>
  );
}
