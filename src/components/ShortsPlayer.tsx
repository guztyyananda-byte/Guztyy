import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bookmark,
  Check,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Heart,
  Play,
  Plus,
  Share2,
  Trash2,
  X,
} from 'lucide-react';
import {
  CURATED_SHORTS,
  buildYouTubeEmbedUrl,
  loadCustomShorts,
  parseYouTubeVideoId,
  saveCustomShorts,
  type ShortVideoItem,
} from '../utils/locationShorts';

export function ShortsPlayer() {
  const [customItems, setCustomItems] = useState<ShortVideoItem[]>(() => loadCustomShorts());
  const allShorts = useMemo(() => [...customItems, ...CURATED_SHORTS], [customItems]);
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [activeIndex, setActiveIndex] = useState(0);
  const [likedIds, setLikedIds] = useState<string[]>([]);
  const [savedIds, setSavedIds] = useState<string[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [urlInput, setUrlInput] = useState('');
  const [titleInput, setTitleInput] = useState('');
  const [categoryInput, setCategoryInput] = useState('Shorts Saya');
  const [formError, setFormError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>(['Semua']);
    for (const s of allShorts) set.add(s.category);
    return Array.from(set);
  }, [allShorts]);

  const filteredShorts = useMemo(() => {
    if (selectedCategory === 'Semua') return allShorts;
    return allShorts.filter((s) => s.category === selectedCategory);
  }, [allShorts, selectedCategory]);

  const safeIdx = filteredShorts.length > 0 ? Math.min(activeIndex, filteredShorts.length - 1) : 0;
  const current = filteredShorts[safeIdx] ?? null;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (addOpen || document.activeElement?.tagName === 'INPUT') return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((prev) => Math.min(filteredShorts.length - 1, prev + 1));
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((prev) => Math.max(0, prev - 1));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [addOpen, filteredShorts.length]);

  const handleAddShort = (e: FormEvent) => {
    e.preventDefault();
    const videoId = parseYouTubeVideoId(urlInput);
    if (!videoId) {
      setFormError('Masukkan tautan YouTube / YouTube Shorts yang valid (contoh: youtube.com/shorts/...).');
      return;
    }
    const newItem: ShortVideoItem = {
      id: `custom-${Date.now()}`,
      videoId,
      title: titleInput.trim() || 'Video YouTube Shorts',
      creator: 'Tautan Anda',
      category: categoryInput.trim() || 'Shorts Saya',
      description: 'Diputar langsung di dalam Obrol dari youtube.com.',
      custom: true,
    };
    const next = [newItem, ...customItems];
    setCustomItems(next);
    saveCustomShorts(next);
    setSelectedCategory('Semua');
    setActiveIndex(0);
    setUrlInput('');
    setTitleInput('');
    setFormError(null);
    setAddOpen(false);
  };

  const handleRemoveCustom = (id: string) => {
    const next = customItems.filter((item) => item.id !== id);
    setCustomItems(next);
    saveCustomShorts(next);
    setActiveIndex(0);
  };

  const toggleLike = (id: string) => {
    setLikedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleSave = (id: string) => {
    setSavedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleShare = async (item: ShortVideoItem) => {
    const shareUrl = `https://www.youtube.com/watch?v=${item.videoId}`;
    await navigator.clipboard.writeText(shareUrl).catch(() => undefined);
    setCopiedId(item.id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="flex-1 overflow-y-auto chat-scrollbar px-3.5 sm:px-6 pt-4 pb-24 md:pb-10">
      <div className="mx-auto max-w-5xl space-y-5">
        {/* Controls & Categories */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setActiveIndex(0);
                }}
                className={`h-8 shrink-0 rounded-full px-3.5 text-[12px] font-medium transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'ios-accent-bg text-white shadow-xs'
                    : 'bg-white dark:bg-[#1C1C1E] text-[#6D6D72] dark:text-[#AEAEB2] border border-black/8 dark:border-white/10'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setAddOpen((v) => !v)}
            className="inline-flex h-9 items-center gap-1.5 rounded-full ios-accent-bg px-4 text-[13px] font-semibold text-white hover:opacity-90 cursor-pointer shrink-0"
          >
            <Plus className="h-4 w-4" />
            Putar Link YouTube Shorts
          </button>
        </div>

        {/* Add Custom YouTube Shorts URL Drawer */}
        {addOpen && (
          <form
            onSubmit={handleAddShort}
            className="ios-grouped-card p-4 space-y-3 animate-ios-context-pop"
          >
            <div className="flex items-center justify-between">
              <div className="text-[14px] font-semibold text-[#000000] dark:text-white">
                Tempel Link youtube.com / Shorts
              </div>
              <button
                type="button"
                onClick={() => setAddOpen(false)}
                className="rounded-full p-1 text-[#8E8E93] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value);
                  setFormError(null);
                }}
                placeholder="https://www.youtube.com/shorts/..."
                required
                className="sm:col-span-2 h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[13px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
              />
              <input
                value={categoryInput}
                onChange={(e) => setCategoryInput(e.target.value)}
                placeholder="Kategori"
                className="h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[13px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
              />
            </div>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                value={titleInput}
                onChange={(e) => setTitleInput(e.target.value)}
                placeholder="Judul singkat (opsional)"
                className="flex-1 h-10 rounded-[10px] border border-black/10 dark:border-white/10 bg-[#F2F2F7] dark:bg-[#2C2C2E] px-3 text-[13px] text-[#000000] dark:text-white focus:outline-none focus:ring-2 ios-accent-ring"
              />
              <button
                type="submit"
                className="h-10 rounded-full ios-accent-bg px-5 text-[13px] font-semibold text-white cursor-pointer shrink-0"
              >
                Tonton di Sini
              </button>
            </div>
            {formError && <p className="text-[12px] text-[#FF3B30]">{formError}</p>}
          </form>
        )}

        {/* Main Shorts Stage + Side Playlist */}
        {current && (
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,390px)_1fr] gap-5 items-start justify-center">
            {/* Vertical iPhone Shorts Frame */}
            <div className="mx-auto w-full max-w-[390px] space-y-2.5">
              {/* Clean non-overlapping header strip */}
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-[#FF3B30]/12 px-3 py-1 text-[11px] font-semibold text-[#FF3B30]">
                  <Play className="h-3 w-3 fill-[#FF3B30] text-[#FF3B30]" />
                  <span>youtube.com · Shorts</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeIdx === 0}
                    onClick={() => setActiveIndex((i) => Math.max(0, i - 1))}
                    aria-label="Shorts sebelumnya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white dark:bg-[#1C1C1E] border border-black/8 dark:border-white/10 text-[#000000] dark:text-white disabled:opacity-35 hover:opacity-80 cursor-pointer transition-transform active:scale-90"
                  >
                    <ChevronUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={safeIdx >= filteredShorts.length - 1}
                    onClick={() => setActiveIndex((i) => Math.min(filteredShorts.length - 1, i + 1))}
                    aria-label="Shorts berikutnya"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white dark:bg-[#1C1C1E] border border-black/8 dark:border-white/10 text-[#000000] dark:text-white disabled:opacity-35 hover:opacity-80 cursor-pointer transition-transform active:scale-90"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div
                key={current.id}
                className="relative w-full aspect-[9/15] max-h-[68vh] rounded-[28px] overflow-hidden bg-[#000000] shadow-[0_24px_60px_rgba(0,0,0,0.28)] border-[3px] border-black/80 dark:border-white/15 animate-ios-shorts-fade"
              >
                <iframe
                  key={current.videoId}
                  src={buildYouTubeEmbedUrl(current.videoId, false)}
                  title={current.title}
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                  className="h-full w-full border-0"
                />
              </div>

              {/* Action & Info Card */}
              <div className="ios-grouped-card p-3.5 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="text-[15px] font-semibold text-[#000000] dark:text-white leading-snug">
                      {current.title}
                    </h3>
                    <p className="text-[12px] text-[#8E8E93] mt-0.5">
                      {current.creator} · {current.category}
                    </p>
                  </div>
                  <span className="rounded-full ios-accent-soft px-2.5 py-0.5 text-[11px] font-mono font-semibold ios-accent-text shrink-0">
                    {safeIdx + 1}/{filteredShorts.length}
                  </span>
                </div>
                <p className="text-[12px] text-[#6D6D72] dark:text-[#AEAEB2] leading-relaxed">
                  {current.description}
                </p>
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-[#C6C6C8]/45 dark:border-[#38383A]">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleLike(current.id)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-all cursor-pointer active:scale-95 ${
                        likedIds.includes(current.id)
                          ? 'bg-[#FF2D55]/15 text-[#FF2D55]'
                          : 'bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5]'
                      }`}
                    >
                      <Heart
                        className={`h-4 w-4 ${likedIds.includes(current.id) ? 'fill-current' : ''}`}
                      />
                      Suka
                    </button>
                    <button
                      type="button"
                      onClick={() => toggleSave(current.id)}
                      className={`inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-[12px] font-semibold transition-all cursor-pointer active:scale-95 ${
                        savedIds.includes(current.id)
                          ? 'ios-accent-soft ios-accent-text'
                          : 'bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#3C3C43] dark:text-[#EBEBF5]'
                      }`}
                    >
                      <Bookmark
                        className={`h-4 w-4 ${savedIds.includes(current.id) ? 'fill-current' : ''}`}
                      />
                      Simpan
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShare(current)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] px-3 text-[12px] font-semibold text-[#3C3C43] dark:text-[#EBEBF5] cursor-pointer"
                    >
                      {copiedId === current.id ? (
                        <Check className="h-4 w-4 text-[#34C759]" />
                      ) : (
                        <Share2 className="h-4 w-4" />
                      )}
                      {copiedId === current.id ? 'Disalin' : 'Salin'}
                    </button>
                  </div>
                  <a
                    href={`https://www.youtube.com/watch?v=${current.videoId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#767680]/12 dark:bg-[#2C2C2E] text-[#8E8E93] hover:text-[#000000] dark:hover:text-white"
                    title="Buka di youtube.com"
                  >
                    <ExternalLink className="h-4 w-4" />
                  </a>
                </div>
              </div>
            </div>

            {/* Playlist Queue */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-2">
                <h2 className="text-[12px] font-semibold uppercase tracking-[0.04em] text-[#6D6D72] dark:text-[#8E8E93]">
                  Daftar Shorts ({filteredShorts.length})
                </h2>
                <span className="text-[11px] text-[#8E8E93]">↑ / ↓ untuk ganti video</span>
              </div>
              <div className="ios-grouped-card overflow-hidden divide-y divide-[#C6C6C8]/50 dark:divide-[#38383A]">
                {filteredShorts.map((item, idx) => {
                  const active = idx === safeIdx;
                  return (
                    <div
                      key={item.id}
                      className={`flex items-center gap-3 p-3 transition-colors ${
                        active ? 'ios-accent-soft' : 'hover:bg-black/[0.025] dark:hover:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setActiveIndex(idx)}
                        className="flex flex-1 items-center gap-3 text-left min-w-0 cursor-pointer"
                      >
                        <div className="relative h-16 w-12 shrink-0 overflow-hidden rounded-[10px] bg-black">
                          <img
                            src={`https://img.youtube.com/vi/${item.videoId}/hqdefault.jpg`}
                            alt={item.title}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                          {active && (
                            <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                              <Play className="h-4 w-4 fill-white text-white" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="text-[14px] font-semibold text-[#000000] dark:text-white line-clamp-2 leading-snug">
                            {item.title}
                          </div>
                          <div className="mt-0.5 text-[11px] text-[#8E8E93] truncate">
                            {item.creator} · {item.category}
                          </div>
                        </div>
                      </button>
                      {item.custom && (
                        <button
                          type="button"
                          onClick={() => handleRemoveCustom(item.id)}
                          aria-label={`Hapus ${item.title}`}
                          className="rounded-full p-2 text-[#FF3B30] hover:bg-[#FF3B30]/10 cursor-pointer shrink-0"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="ios-grouped-card p-3.5 text-[12px] text-[#8E8E93] leading-relaxed">
                Semua video diputar langsung dari <strong>youtube.com</strong> di dalam Obrol tanpa keluar dari aplikasi. Klik <strong>Putar Link YouTube Shorts</strong> di atas untuk menambahkan tautan Shorts favorit Anda.
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
