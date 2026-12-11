import React, { useRef, useState } from 'react';
import { Camera, RotateCcw, Loader2 } from 'lucide-react';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AppConfig } from '../types';
import { compressImageFile, DEFAULT_HERO_BANNER } from '../utils/helpers';

interface HeroBannerCardProps {
  bannerUrl: string;
  isAdmin: boolean;
  appConfig: AppConfig;
  onLocalOverride?: (url: string) => void;
  allowAllEdit?: boolean;
  compact?: boolean;
}

export const HeroBannerCard: React.FC<HeroBannerCardProps> = ({
  bannerUrl,
  isAdmin,
  appConfig,
  onLocalOverride,
  allowAllEdit = false,
  compact = false,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const canEdit = isAdmin || allowAllEdit;
  const activeSrc = bannerUrl || DEFAULT_HERO_BANNER;

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setSaving(true);
    try {
      const compressed = await compressImageFile(file, 1400, 950, 0.82, 240000);
      setImgFailed(false);
      if (onLocalOverride) {
        onLocalOverride(compressed);
      } else if (isAdmin) {
        try {
          await setDoc(
            doc(db, 'settings', 'app_config'),
            {
              ...appConfig,
              heroBannerUrl: compressed,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'settings/app_config');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'बैनर अपलोड करने में त्रुटि हुई');
    } finally {
      setSaving(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleResetDefault = async () => {
    setErrorMsg(null);
    setSaving(true);
    try {
      setImgFailed(false);
      if (onLocalOverride) {
        onLocalOverride(DEFAULT_HERO_BANNER);
      } else if (isAdmin) {
        try {
          await setDoc(
            doc(db, 'settings', 'app_config'),
            {
              ...appConfig,
              heroBannerUrl: DEFAULT_HERO_BANNER,
              updatedAt: serverTimestamp(),
            },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, 'settings/app_config');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <section
      aria-label="ओटला बावसी मित्र मंडल मुख्य बैनर"
      className="relative bg-[#FAF6EE] border-2 border-[#D4AF37]/70 rounded-2xl overflow-hidden shadow-sm"
    >
      <div className="bg-gradient-to-b from-[#FAF6EE] to-[#FDF9F0] p-2 sm:p-3">
        {!imgFailed ? (
          <img
            src={activeSrc}
            alt="ॐ ओटला बावसी मित्र मंडल नयागांव"
            referrerPolicy="no-referrer"
            onError={() => setImgFailed(true)}
            className={`w-full object-contain rounded-xl mx-auto block ${
              compact ? 'max-h-[280px]' : 'max-h-[520px]'
            }`}
            style={{ width: '100%', objectFit: 'contain' }}
          />
        ) : (
          <div className="w-full py-10 px-4 rounded-xl bg-[#FAF6EE] border border-[#D4AF37]/50 text-center space-y-2">
            <div className="text-2xl font-bold text-[#B91C1C]">ॐ</div>
            <h1 className="text-2xl sm:text-4xl font-extrabold text-[#B91C1C]">ओटला बावसी</h1>
            <p className="text-lg sm:text-2xl font-bold text-[#1E3A8A]">मित्र मंडल</p>
            <div className="inline-block bg-[#B91C1C] text-white border-2 border-[#FACC15] px-5 py-1 rounded-full text-sm font-bold">
              नयागांव...
            </div>
          </div>
        )}
      </div>

      {canEdit && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 bg-[#FDF9F0] border-t border-[#D4AF37]/40">
          <span className="text-xs text-stone-600 font-medium">
            {onLocalOverride ? 'पोस्टर हेडर बैनर टेम्पलेट' : 'होम डैशबोर्ड मुख्य बैनर'}
          </span>
          <div className="flex items-center gap-2">
            {activeSrc !== DEFAULT_HERO_BANNER && (
              <button
                type="button"
                onClick={handleResetDefault}
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-stone-700 text-xs font-semibold hover:bg-stone-50 transition-colors cursor-pointer min-h-[36px] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                डिफ़ॉल्ट बैनर
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554] transition-colors cursor-pointer min-h-[36px] whitespace-nowrap"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Camera className="w-3.5 h-3.5" />
              )}
              Edit Banner
            </button>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
      )}

      {errorMsg && (
        <div className="px-4 py-2 bg-red-50 text-[#B91C1C] text-xs font-medium border-t border-red-200">
          {errorMsg}
        </div>
      )}
    </section>
  );
};
