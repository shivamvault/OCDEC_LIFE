import { Copy, Download, Share2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { copyPngBlobToClipboard, downloadPngBlob } from '../../services/boardImageExport';
import { useAppStore } from '../../store/useAppStore';

interface ShareBoardImageModalProps {
  blob: Blob | null;
  filename: string;
  title: string;
  onClose: () => void;
}

export function ShareBoardImageModal({
  blob,
  filename,
  title,
  onClose,
}: ShareBoardImageModalProps) {
  const { showToast } = useAppStore();
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!blob) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [blob]);

  useEffect(() => {
    if (!blob) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [blob, onClose]);

  if (!blob || !previewUrl) return null;

  const canNativeShare =
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function';

  const handleNativeShare = async () => {
    try {
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ title, files: [file] });
        showToast('Shared board image');
      } else {
        downloadPngBlob(blob, filename);
        showToast('Downloaded PNG image');
      }
    } catch (err) {
      if ((err as { name?: string })?.name !== 'AbortError') {
        downloadPngBlob(blob, filename);
        showToast('Downloaded PNG image');
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share Board as Image"
        onClick={(e) => e.stopPropagation()}
        className="animate-modal-pop w-full max-w-2xl bg-white dark:bg-[#131C19] border border-[#E6E0D6] dark:border-white/12 rounded-2xl shadow-2xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Share2 className="w-4 h-4 text-[#B85D38] dark:text-[#E2A26E]" />
            <h3 className="text-sm font-semibold text-[#1C1917] dark:text-[#FAF8F5]">
              Share {title} as Image
            </h3>
          </div>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="p-1 rounded-lg text-[#8A8279] hover:bg-[#FAF8F5] dark:hover:bg-white/10"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-xl border border-[#E6E0D6] dark:border-white/10 bg-[#FAF8F5] dark:bg-[#0B110F] p-2 max-h-[58vh] overflow-auto flex items-center justify-center">
          <img
            src={previewUrl}
            alt={`${title} preview`}
            className="max-w-full max-h-[52vh] rounded-lg object-contain shadow-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={async () => {
              try {
                await copyPngBlobToClipboard(blob);
                showToast('Image copied to clipboard');
              } catch (err) {
                showToast(err instanceof Error ? err.message : 'Copy failed — use Download PNG');
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#E6E0D6] dark:border-white/15 text-[#1C1917] dark:text-[#FAF8F5] font-medium hover:bg-[#FAF8F5] dark:hover:bg-white/10"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy Image
          </button>

          {canNativeShare && (
            <button
              type="button"
              onClick={handleNativeShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#4A7856] text-white font-medium hover:opacity-90"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              downloadPngBlob(blob, filename);
              showToast('Downloaded PNG image');
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1C1917] dark:bg-[#E2A26E] text-white dark:text-[#141210] font-semibold hover:opacity-90"
          >
            <Download className="w-3.5 h-3.5" />
            Download PNG
          </button>
        </div>
      </div>
    </div>
  );
}
