import { useEffect, useState } from 'react';
import { Download, FileText, Loader2, X } from 'lucide-react';
import { authFetch } from '../lib/firebase';
import { formatFileSize, isAudioMime, isVideoMime, type AttachmentMeta } from '../utils/chatLogic';
import { VoiceNotePlayer } from './VoiceNotePlayer';

interface AttachmentViewProps {
  attachment: AttachmentMeta;
  isMine: boolean;
}

export function AttachmentView({ attachment, isMine }: AttachmentViewProps) {
  const isAudio = Boolean(attachment.isAudio) || isAudioMime(attachment.mime);
  const isVideo = Boolean(attachment.isVideo) || isVideoMime(attachment.mime);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(attachment.isImage || isVideo);
  const [downloading, setDownloading] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!attachment.isImage && !isVideo) return;
    let active = true;
    let createdUrl: string | null = null;

    const load = async () => {
      try {
        const res = await authFetch(`/api/attachments/${attachment.messageId}`);
        if (!res.ok) throw new Error('Failed');
        const blob = await res.blob();
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setBlobUrl(createdUrl);
      } catch {
        if (active) setFailed(true);
      } finally {
        if (active) setLoading(false);
      }
    };
    void load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment.isImage, attachment.messageId, isVideo]);

  if (isAudio) {
    return <VoiceNotePlayer messageId={attachment.messageId} isMine={isMine} />;
  }

  if (isVideo) {
    return (
      <div className="mb-1.5 overflow-hidden rounded-xl border border-slate-200/70 dark:border-slate-700/70 bg-black max-w-[280px] sm:max-w-[320px]">
        {loading ? (
          <div className="flex h-36 w-56 items-center justify-center text-white/70">
            <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          </div>
        ) : failed || !blobUrl ? (
          <div className="flex h-20 w-56 items-center justify-center px-3 text-xs text-slate-300">
            Gagal memuat video
          </div>
        ) : (
          <video src={blobUrl} controls playsInline className="max-h-60 w-full" />
        )}
      </div>
    );
  }

  const handleDownload = async () => {
    setDownloading(true);
    try {
      const res = await authFetch(`/api/attachments/${attachment.messageId}`);
      if (!res.ok) return;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = attachment.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloading(false);
    }
  };

  if (attachment.isImage) {
    return (
      <>
        <div className="mb-1.5 overflow-hidden rounded-xl border border-slate-200/70 dark:border-slate-700/70 bg-slate-100 dark:bg-slate-800 max-w-[280px] sm:max-w-[320px]">
          {loading ? (
            <div className="flex h-40 w-56 items-center justify-center text-slate-500 dark:text-slate-400">
              <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
            </div>
          ) : failed || !blobUrl ? (
            <div className="flex h-24 w-56 items-center justify-center px-3 text-xs text-slate-500 dark:text-slate-400">
              Gagal memuat gambar
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              aria-label={`Perbesar gambar ${attachment.name}`}
              className="block w-full cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-teal-600"
            >
              <img
                src={blobUrl}
                alt={attachment.name}
                className="max-h-64 w-full object-cover transition-transform duration-300 ease-out hover:scale-[1.03]"
              />
            </button>
          )}
        </div>

        {previewOpen && blobUrl && (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Pratinjau ${attachment.name}`}
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 backdrop-blur-sm p-4 animate-fade-in"
            onClick={() => setPreviewOpen(false)}
          >
            <div
              className="relative max-h-[90vh] max-w-[92vw] flex flex-col items-center gap-3 animate-modal-in"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex w-full items-center justify-between gap-4 text-white">
                <span className="truncate text-sm font-medium">{attachment.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleDownload()}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-white/15 px-3 text-xs font-medium text-white hover:bg-white/25 transition-colors cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    Unduh
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewOpen(false)}
                    aria-label="Tutup pratinjau gambar"
                    className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-white/15 text-white hover:bg-white/25 transition-colors cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
              <img
                src={blobUrl}
                alt={attachment.name}
                className="max-h-[82vh] max-w-[92vw] rounded-lg object-contain shadow-2xl"
              />
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleDownload()}
      disabled={downloading}
      aria-label={`Unduh file ${attachment.name}`}
      className={`mb-1.5 flex w-full max-w-[280px] items-center gap-2.5 rounded-lg border px-3 py-2 text-left transition-colors cursor-pointer ${
        isMine
          ? 'border-white/25 bg-teal-800/50 text-white hover:bg-teal-800/75'
          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md ${
          isMine ? 'bg-white/15 text-white' : 'bg-slate-100 dark:bg-slate-800 text-teal-700 dark:text-teal-400'
        }`}
      >
        {downloading ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <FileText className="h-4 w-4" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs font-medium">{attachment.name}</div>
        <div className={`text-[11px] font-mono tabular-nums ${isMine ? 'text-teal-100/85' : 'text-slate-500 dark:text-slate-400'}`}>
          {formatFileSize(attachment.size)}
        </div>
      </div>
      <Download className={`h-4 w-4 shrink-0 ${isMine ? 'text-teal-100' : 'text-slate-400'}`} aria-hidden="true" />
    </button>
  );
}
