import React, { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FACC15] text-[#172554] border border-[#D4AF37] text-xs font-bold hover:bg-yellow-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-xs"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">📲 मोबाइल में ऐप इंस्टॉल करें</span>
        <span className="sm:hidden">📲 ऐप इंस्टॉल</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl border border-[#D4AF37]/60 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-[#172554]">
                मोबाइल में ऐप इंस्टॉल करें
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-2.5 text-sm text-stone-700 leading-relaxed">
                <p className="font-semibold text-[#B91C1C]">iPhone / iPad (Safari) निर्देश:</p>
                <p className="flex items-start gap-2">
                  <span>1.</span>
                  <span>
                    Safari ब्राउज़र के नीचे <strong>Share</strong> (<Share className="w-4 h-4 inline mx-0.5" />) बटन पर टैप करें।
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span>2.</span>
                  <span>
                    नीचे स्क्रॉल करें और <strong>&quot;Add to Home Screen&quot;</strong> चुनें।
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <span>3.</span>
                  <span>
                    ऊपर <strong>Add</strong> दबाएं — ऐप आपकी होम स्क्रीन पर आ जाएगा!
                  </span>
                </p>
              </div>
            ) : (
              <div className="space-y-2 text-sm text-stone-700 leading-relaxed">
                <p className="font-semibold text-[#B91C1C]">Android / Chrome निर्देश:</p>
                <p>1. ब्राउज़र के ऊपरी दाएँ कोने में <strong>⋮ (Menu)</strong> बटन दबाएं।</p>
                <p>2. <strong>&quot;Install app&quot;</strong> या <strong>&quot;Add to Home screen&quot;</strong> पर टैप करें।</p>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-[#1E3A8A] text-white text-sm font-semibold hover:bg-[#172554] cursor-pointer"
            >
              ठीक है
            </button>
          </div>
        </div>
      )}
    </>
  );
};
