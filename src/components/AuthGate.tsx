import React, { useState } from 'react';
import { doc, getDoc } from 'firebase/firestore';
import {
  ArrowLeft,
  KeyRound,
  Loader2,
  LogIn,
  Phone,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import {
  BOOTSTRAPPED_ADMIN_MOBILE,
  db,
  handleFirestoreError,
  OperationType,
} from '../firebase';
import { UserRole } from '../types';
import { DEFAULT_HERO_BANNER, normalizeMobile, sha256Hex } from '../utils/helpers';
import { ensureDefaultConfigs } from '../utils/seedData';

interface AuthGateProps {
  onUnlockSession: (session: {
    role: UserRole;
    memberId: string;
    memberName: string;
    mobile: string;
  }) => void;
}

interface PendingAdminInfo {
  mobile: string;
  memberId: string;
  memberName: string;
  isRegisteredMember: boolean;
}

export const AuthGate: React.FC<AuthGateProps> = ({ onUnlockSession }) => {
  const [mobileInput, setMobileInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [pendingAdmin, setPendingAdmin] = useState<PendingAdminInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleMobileSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = normalizeMobile(mobileInput);

    if (cleaned.length !== 10 || !/^[0-9]{10}$/.test(cleaned)) {
      setErrorMsg('कृपया 10 अंकों का सही मोबाइल नंबर दर्ज करें।');
      return;
    }

    setErrorMsg(null);
    setLoading(true);

    try {
      const mobileHash = await sha256Hex(cleaned);
      const lookupRef = doc(db, 'member_lookup', mobileHash);

      let lookupSnap;
      try {
        lookupSnap = await getDoc(lookupRef);
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `member_lookup/${mobileHash}`);
      }

      const isBootstrappedAdmin = cleaned === BOOTSTRAPPED_ADMIN_MOBILE;

      if (!lookupSnap.exists() && !isBootstrappedAdmin) {
        setErrorMsg(
          'यह मोबाइल नंबर मंडल में पंजीकृत नहीं है। कृपया एडमिन धूलजी पाटीदार से संपर्क करें।'
        );
        setLoading(false);
        return;
      }

      const lookupData = lookupSnap.exists() ? lookupSnap.data() : null;

      if (lookupData && lookupData.isActive === false && !isBootstrappedAdmin) {
        setErrorMsg('आपका सदस्य खाता वर्तमान में निष्क्रिय है। कृपया एडमिन से संपर्क करें।');
        setLoading(false);
        return;
      }

      const isAdminAccount =
        isBootstrappedAdmin || (lookupData !== null && lookupData.role === 'admin');

      if (isAdminAccount) {
        setPendingAdmin({
          mobile: cleaned,
          memberId: lookupData?.memberId ? String(lookupData.memberId) : 'admin_root',
          memberName: lookupData?.name ? String(lookupData.name) : 'धूलजी पाटीदार (एडमिन)',
          isRegisteredMember: Boolean(lookupData),
        });
        setPinInput('');
        setLoading(false);
        return;
      }

      // Direct Member Login
      onUnlockSession({
        role: 'member',
        memberId: String(lookupData?.memberId || ''),
        memberName: String(lookupData?.name || 'सदस्य'),
        mobile: cleaned,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? `लॉगिन में समस्या: ${err.message}`
          : 'लॉगिन सत्यापन में त्रुटि हुई। कृपया पुनः प्रयास करें।'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleAdminPinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingAdmin) return;

    const cleanPin = pinInput.trim();
    if (!/^[0-9]{4,8}$/.test(cleanPin)) {
      setErrorMsg('कृपया 4 से 8 अंकों का सही एडमिन पिन दर्ज करें।');
      return;
    }

    setErrorMsg(null);
    setLoading(true);
    try {
      await ensureDefaultConfigs();

      let secSnap;
      try {
        secSnap = await getDoc(doc(db, 'settings', 'admin_security'));
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, 'settings/admin_security');
      }

      const storedPin = secSnap.exists() ? String(secSnap.data().adminPin || '2026') : '2026';
      if (cleanPin !== storedPin) {
        setErrorMsg('गलत एडमिन पिन! कृपया पुनः प्रयास करें।');
        setLoading(false);
        return;
      }

      onUnlockSession({
        role: 'admin',
        memberId: pendingAdmin.memberId,
        memberName: pendingAdmin.memberName,
        mobile: pendingAdmin.mobile,
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'एडमिन पिन सत्यापन विफल रहा। कृपया पुनः प्रयास करें।'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF6EE] flex flex-col justify-center py-6 px-4 sm:px-6 lg:px-8">
      <div className="max-w-3xl w-full mx-auto space-y-6">
        {/* Permanent Hero Banner */}
        <div className="bg-white border-2 border-[#D4AF37]/80 rounded-2xl p-2 sm:p-3 shadow-sm">
          <img
            src={DEFAULT_HERO_BANNER}
            alt="ॐ ओटला बावसी मित्र मंडल नयागांव"
            referrerPolicy="no-referrer"
            className="w-full max-h-[380px] object-contain rounded-xl mx-auto block"
            style={{ width: '100%', objectFit: 'contain' }}
          />
        </div>

        {/* Direct Mobile Login Card */}
        <div className="bg-white border border-[#D4AF37]/50 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172554]">
              ओटला बावसी मित्र मंडल पाटीदार, नयागांव
            </h1>
            <p className="text-sm text-stone-600">
              केवल पंजीकृत मोबाइल नंबर से सीधा व सुरक्षित प्रवेश
            </p>
          </div>

          {!pendingAdmin ? (
            <form onSubmit={(e) => void handleMobileSubmit(e)} className="max-w-md mx-auto space-y-4">
              <div>
                <label
                  htmlFor="login-mobile-input"
                  className="block text-sm font-semibold text-[#172554] mb-1.5"
                >
                  मोबाइल नंबर दर्ज करें
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="login-mobile-input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    maxLength={16}
                    value={mobileInput}
                    onChange={(e) => {
                      setMobileInput(e.target.value);
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="10 अंकों का मोबाइल नंबर (जैसे: 9173207775)"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num text-base bg-white"
                    required
                  />
                </div>
                <p className="mt-1.5 text-xs text-stone-500">
                  +91 या 0 के साथ या बिना भी नंबर दर्ज कर सकते हैं।
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#B91C1C] text-white font-semibold text-sm sm:text-base hover:bg-[#991B1B] transition-colors cursor-pointer shadow-sm"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <LogIn className="w-5 h-5 text-[#FACC15]" />
                )}
                लॉगिन करें (Login)
              </button>
            </form>
          ) : (
            <form onSubmit={(e) => void handleAdminPinSubmit(e)} className="max-w-md mx-auto space-y-4">
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FDF9F0] border border-[#D4AF37]/50">
                <div className="min-w-0">
                  <p className="text-xs text-stone-500">अधिकृत एडमिन नंबर</p>
                  <p className="text-sm font-bold text-[#172554] truncate">
                    {pendingAdmin.memberName} ·{' '}
                    <span className="font-mono-num">{pendingAdmin.mobile}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setPendingAdmin(null);
                    setPinInput('');
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  नंबर बदलें
                </button>
              </div>

              <div>
                <label
                  htmlFor="admin-pin-input"
                  className="block text-sm font-semibold text-[#172554] mb-1.5"
                >
                  4-अंकीय एडमिन पिन (Admin PIN) दर्ज करें
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    id="admin-pin-input"
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    autoFocus
                    value={pinInput}
                    onChange={(e) => {
                      setPinInput(e.target.value.replace(/\D/g, ''));
                      if (errorMsg) setErrorMsg(null);
                    }}
                    placeholder="एडमिन पिन दर्ज करें (डिफ़ॉल्ट: 2026)"
                    className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num text-base bg-white"
                    required
                  />
                </div>
                <p className="mt-1.5 text-xs text-stone-500">
                  प्रारंभिक डिफ़ॉल्ट एडमिन पिन <span className="font-mono-num font-semibold text-stone-700">2026</span> है।
                </p>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#B91C1C] text-white font-semibold text-sm sm:text-base hover:bg-[#991B1B] transition-colors cursor-pointer shadow-sm"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#FACC15]" />
                )}
                एडमिन लॉगिन करें
              </button>

              {pendingAdmin.isRegisteredMember && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={() =>
                    onUnlockSession({
                      role: 'member',
                      memberId: pendingAdmin.memberId,
                      memberName: pendingAdmin.memberName,
                      mobile: pendingAdmin.mobile,
                    })
                  }
                  className="w-full min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-[#1E3A8A] bg-white text-[#1E3A8A] text-xs sm:text-sm font-semibold hover:bg-blue-50 transition-colors cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" />
                  केवल सदस्य (View-Only) के रूप में प्रवेश करें
                </button>
              )}
            </form>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="max-w-md mx-auto p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-[#B91C1C]"
            >
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
