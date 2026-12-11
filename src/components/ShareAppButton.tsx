import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, MessageCircle, Share2, X } from 'lucide-react';

interface ShareAppButtonProps {
  variant?: 'header' | 'menu';
}

const SHARE_TITLE = 'ओटला बावसी मित्र मंडल पाटीदार, नयागांव';
const SHARE_TEXT =
  '🙏 जय ओटला बावसी 🙏\nओटला बावसी मित्र मंडल पाटीदार, नयागांव के आधिकारिक ऐप से जुड़ने और चंदा, दान, रसीद व आभार बैनर देखने के लिए नीचे दिए गए लिंक पर क्लिक करें:';

export const ShareAppButton: React.FC<ShareAppButtonProps> = ({ variant = 'header' }) => {
  const [showFallbackModal, setShowFallbackModal] = useState(false);
  const [copied, setCopied] = useState(false);

  const getAppUrl = () => {
    if (typeof window === 'undefined') return '';
    return window.location.origin;
  };

  const handleShareClick = async () => {
    const appUrl = getAppUrl();

    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: SHARE_TITLE,
          text: SHARE_TEXT,
          url: appUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') {
          return;
        }
        // Fall through to clean fallback modal if native share is blocked or unsupported
      }
    }

    setCopied(false);
    setShowFallbackModal(true);
  };

  const handleCopyLink = async () => {
    const appUrl = getAppUrl();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(appUrl);
      } else {
        const input = document.createElement('textarea');
        input.value = appUrl;
        input.style.position = 'fixed';
        input.style.opacity = '0';
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        document.body.removeChild(input);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(false);
    }
  };

  const appUrl = getAppUrl();
  const whatsappShareUrl = `https://wa.me/?text=${encodeURIComponent(`${SHARE_TEXT}\n${appUrl}`)}`;

  return (
    <>
      {variant === 'header' ? (
        <button
          type="button"
          onClick={() => void handleShareClick()}
          title="ऐप शेयर करें (Share App)"
          className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#1E3A8A] text-white text-xs font-bold hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
        >
          <Share2 className="w-3.5 h-3.5 text-[#FACC15] shrink-0" />
          <span className="hidden sm:inline">📲 ऐप शेयर करें</span>
          <span className="sm:hidden">📲 शेयर</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={() => void handleShareClick()}
          className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
        >
          <Share2 className="w-4 h-4 text-[#FACC15] shrink-0" />
          <span>📲 ऐप शेयर करें (Share App)</span>
        </button>
      )}

      {showFallbackModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="share-app-modal-title"
          >
            <div className="w-full max-w-md rounded-2xl bg-white p-5 sm:p-6 shadow-xl border border-[#D4AF37]/70 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <h3
                  id="share-app-modal-title"
                  className="text-base sm:text-lg font-bold text-[#172554] flex items-center gap-2"
                >
                  <Share2 className="w-5 h-5 text-[#B91C1C]" />
                  📲 ऐप शेयर करें
                </h3>
                <button
                  type="button"
                  onClick={() => setShowFallbackModal(false)}
                  aria-label="बंद करें"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer text-stone-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="bg-[#FFFBEB] border border-[#D4AF37]/50 rounded-xl p-3.5 space-y-1.5 text-xs sm:text-sm text-stone-700">
                <p className="font-bold text-[#B91C1C]">{SHARE_TITLE}</p>
                <p className="whitespace-pre-line leading-relaxed">{SHARE_TEXT}</p>
                <p className="font-mono-num text-xs text-[#1E3A8A] break-all pt-1 select-all">
                  {appUrl}
                </p>
              </div>

              <div className="space-y-2.5">
                <a
                  href={whatsappShareUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full min-h-[46px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white font-semibold text-sm hover:bg-emerald-700 transition-colors cursor-pointer shadow-xs"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  <span>🟢 WhatsApp पर भेजें</span>
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="w-full min-h-[46px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-[#1E3A8A] bg-white text-[#1E3A8A] font-semibold text-sm hover:bg-blue-50 transition-colors cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 shrink-0" />
                  )}
                  <span>📋 लिंक कॉपी करें (Copy Link)</span>
                </button>
              </div>

              {copied && (
                <div
                  role="status"
                  className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm font-semibold text-emerald-800 text-center"
                >
                  ऐप का लिंक कॉपी हो गया है!
                </div>
              )}
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
