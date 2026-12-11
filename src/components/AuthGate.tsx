import React, { useState } from 'react';
import { signInWithPopup, signInWithRedirect, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { KeyRound, Loader2, LogOut, Phone, ShieldCheck, Smartphone, UserCheck } from 'lucide-react';
import {
  auth,
  authPersistenceReady,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  googleProvider,
  handleFirestoreError,
  isInCrossOriginIframe,
  isMobileDevice,
  OperationType,
} from '../firebase';
import { UserRole } from '../types';
import { DEFAULT_HERO_BANNER, sha256Hex } from '../utils/helpers';
import { ensureDefaultConfigs } from '../utils/seedData';

interface AuthGateProps {
  firebaseUser: User | null;
  isAuthorizedAdminAccount: boolean;
  externalError?: string | null;
  onUnlockSession: (session: {
    role: UserRole;
    memberId: string;
    memberName: string;
    mobile?: string;
  }) => void;
}

export const AuthGate: React.FC<AuthGateProps> = ({
  firebaseUser,
  isAuthorizedAdminAccount,
  externalError = null,
  onUnlockSession,
}) => {
  const [loginMode, setLoginMode] = useState<'member' | 'admin'>(
    isAuthorizedAdminAccount ? 'admin' : 'member'
  );
  const [mobileInput, setMobileInput] = useState('');
  const [pinInput, setPinInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleGoogleSignIn = async (forceRedirect = false) => {
    setErrorMsg(null);
    setLoading(true);
    try {
      await authPersistenceReady;
      const onMobile = isMobileDevice();
      const inIframe = isInCrossOriginIframe();

      if (forceRedirect || (onMobile && !inIframe)) {
        await signInWithRedirect(auth, googleProvider);
        return;
      }

      try {
        await signInWithPopup(auth, googleProvider);
        setLoading(false);
      } catch (popupErr: unknown) {
        const code = (popupErr as { code?: string })?.code || '';
        const shouldFallbackToRedirect =
          code === 'auth/popup-blocked' ||
          code === 'auth/operation-not-supported-in-this-environment' ||
          (onMobile &&
            (code === 'auth/popup-closed-by-user' ||
              code === 'auth/cancelled-popup-request' ||
              code === 'auth/internal-error'));

        if (shouldFallbackToRedirect) {
          await signInWithRedirect(auth, googleProvider);
          return;
        }
        throw popupErr;
      }
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain') {
        setErrorMsg(
          'यह डोमेन Firebase Authorized Domains में जुड़ा नहीं है। कृपया Firebase Console में इस डोमेन को जोड़ें।'
        );
      } else if (code === 'auth/network-request-failed') {
        setErrorMsg('इंटरनेट कनेक्शन उपलब्ध नहीं है। कृपया नेटवर्क जांचकर पुनः प्रयास करें।');
      } else if (code === 'auth/popup-closed-by-user') {
        setErrorMsg('Google साइन-इन विंडो बंद हो गई। कृपया पुनः प्रयास करें या Redirect विकल्प चुनें।');
      } else {
        setErrorMsg(
          err instanceof Error ? `Google साइन-इन त्रुटि: ${err.message}` : 'साइन-इन विफल रहा।'
        );
      }
      setLoading(false);
    }
  };

  const handleMemberVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    const cleaned = mobileInput.replace(/\D/g, '');
    if (cleaned.length !== 10) {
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

      if (!lookupSnap.exists()) {
        setErrorMsg(
          'यह मोबाइल नंबर मंडल डेटाबेस में पंजीकृत नहीं है। केवल एडमिन द्वारा जोड़े गए सदस्य ही लॉगिन कर सकते हैं।'
        );
        setLoading(false);
        return;
      }

      const data = lookupSnap.data();
      if (!data.isActive) {
        setErrorMsg('आपका सदस्य खाता वर्तमान में निष्क्रिय है। कृपया एडमिन से संपर्क करें।');
        setLoading(false);
        return;
      }

      // Bind verified session document for Firestore rules
      try {
        await setDoc(doc(db, 'user_sessions', firebaseUser.uid), {
          uid: firebaseUser.uid,
          memberId: data.memberId,
          mobileHash,
          role: 'member',
          verifiedAt: serverTimestamp(),
        });
      } catch (err) {
        handleFirestoreError(err, OperationType.WRITE, `user_sessions/${firebaseUser.uid}`);
      }

      onUnlockSession({
        role: 'member',
        memberId: data.memberId,
        memberName: data.name,
        mobile: cleaned,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'सत्यापन में त्रुटि हुई।');
    } finally {
      setLoading(false);
    }
  };

  const handleAdminUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser) return;
    if (!isAuthorizedAdminAccount) {
      setErrorMsg('यह Google खाता एडमिन के रूप में अधिकृत नहीं है। कृपया सदस्य लॉगिन चुनें।');
      return;
    }
    const cleanPin = pinInput.trim();
    if (cleanPin.length < 4) {
      setErrorMsg('कृपया सही एडमिन पिन दर्ज करें।');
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
        memberId: 'admin_root',
        memberName: firebaseUser.displayName || 'मंडल एडमिन (धूलजी पाटीदार)',
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'एडमिन सत्यापन विफल रहा।');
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

        {/* Auth Card */}
        <div className="bg-white border border-[#D4AF37]/50 rounded-2xl p-5 sm:p-7 shadow-sm space-y-5">
          <div className="text-center space-y-1">
            <h1 className="text-xl sm:text-2xl font-bold text-[#172554]">
              ओटला बावसी मित्र मंडल पाटीदार, नयागांव
            </h1>
            <p className="text-sm text-stone-600">
              केवल पंजीकृत सदस्य एवं अधिकृत एडमिन के लिए सुरक्षित प्रवेश
            </p>
          </div>

          {!firebaseUser ? (
            <div className="max-w-md mx-auto space-y-4 pt-2">
              <div className="bg-[#FDF9F0] border border-[#D4AF37]/40 rounded-xl p-4 text-xs sm:text-sm text-stone-700 leading-relaxed">
                सुरक्षा सत्यापन के लिए पहले अपने Google खाते से साइन-इन करें, उसके बाद अपना पंजीकृत मोबाइल नंबर या एडमिन पिन दर्ज करें।
              </div>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn(false)}
                disabled={loading}
                className="w-full min-h-[48px] flex items-center justify-center gap-3 px-5 py-3 rounded-xl bg-[#B91C1C] text-white font-semibold text-sm sm:text-base hover:bg-[#991B1B] transition-colors cursor-pointer shadow-sm"
              >
                {loading ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-[#FACC15]" />
                )}
                Google से सुरक्षित साइन-इन करें
              </button>
              <button
                type="button"
                onClick={() => void handleGoogleSignIn(true)}
                disabled={loading}
                className="w-full py-2 text-xs font-semibold text-[#1E3A8A] hover:text-[#172554] underline cursor-pointer"
              >
                मोबाइल पॉपअप नहीं खुल रहा? Redirect से साइन-इन करें
              </button>
            </div>
          ) : (
            <div className="max-w-md mx-auto space-y-5">
              {/* Signed-in user bar */}
              <div className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#FDF9F0] border border-[#D4AF37]/40">
                <div className="min-w-0">
                  <p className="text-xs text-stone-500">साइन-इन खाता</p>
                  <p className="text-sm font-semibold text-[#172554] truncate">
                    {firebaseUser.email}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => signOut(auth)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer shrink-0"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  बदलें
                </button>
              </div>

              {/* Role Mode Switch */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-stone-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('member');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'member'
                      ? 'bg-white text-[#172554] shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <Smartphone className="w-4 h-4" />
                  सदस्य लॉगिन
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLoginMode('admin');
                    setErrorMsg(null);
                  }}
                  className={`min-h-[44px] flex items-center justify-center gap-2 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    loginMode === 'admin'
                      ? 'bg-[#B91C1C] text-white shadow-sm'
                      : 'text-stone-600 hover:text-stone-900'
                  }`}
                >
                  <KeyRound className="w-4 h-4" />
                  एडमिन लॉगिन
                </button>
              </div>

              {loginMode === 'member' ? (
                <form onSubmit={handleMemberVerify} className="space-y-4">
                  <div>
                    <label
                      htmlFor="member-mobile"
                      className="block text-sm font-semibold text-[#172554] mb-1.5"
                    >
                      पंजीकृत 10-अंकीय मोबाइल नंबर
                    </label>
                    <div className="relative">
                      <Phone className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="member-mobile"
                        type="tel"
                        inputMode="numeric"
                        maxLength={10}
                        value={mobileInput}
                        onChange={(e) => setMobileInput(e.target.value.replace(/\D/g, ''))}
                        placeholder="उदा. 9826011102"
                        className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#1E3A8A] font-mono-num text-base bg-white"
                        required
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-stone-500">
                      केवल एडमिन द्वारा पंजीकृत मोबाइल नंबर को ही प्रवेश मिलेगा।
                    </p>
                  </div>

                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#1E3A8A] text-white font-semibold text-sm hover:bg-[#172554] transition-colors cursor-pointer"
                  >
                    {loading ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <UserCheck className="w-4 h-4" />
                    )}
                    सदस्य के रूप में प्रवेश करें
                  </button>
                </form>
              ) : (
                <form onSubmit={handleAdminUnlock} className="space-y-4">
                  {!isAuthorizedAdminAccount ? (
                    <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs sm:text-sm text-amber-900">
                      एडमिन लॉगिन केवल अधिकृत एडमिन ईमेल ({BOOTSTRAPPED_ADMIN_EMAIL} या एडमिन द्वारा जोड़े गए एडमिन) के लिए है। सामान्य सदस्य कृपया "सदस्य लॉगिन" चुनें।
                    </div>
                  ) : (
                    <>
                      <div>
                        <label
                          htmlFor="admin-pin"
                          className="block text-sm font-semibold text-[#172554] mb-1.5"
                        >
                          एडमिन पिन (Admin PIN)
                        </label>
                        <div className="relative">
                          <KeyRound className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            id="admin-pin"
                            type="password"
                            inputMode="numeric"
                            maxLength={8}
                            value={pinInput}
                            onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
                            placeholder="4 से 8 अंकों का एडमिन पिन"
                            className="w-full pl-10 pr-4 py-3 rounded-xl border border-stone-300 focus:outline-none focus:ring-2 focus:ring-[#B91C1C] font-mono-num text-base bg-white"
                            required
                          />
                        </div>
                        <p className="mt-1.5 text-xs text-stone-500">
                          प्रारंभिक डिफ़ॉल्ट पिन <span className="font-mono-num font-semibold text-stone-700">2026</span> है (सेटिंग्स से कभी भी बदला जा सकता है)।
                        </p>
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full min-h-[48px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#B91C1C] text-white font-semibold text-sm hover:bg-[#991B1B] transition-colors cursor-pointer"
                      >
                        {loading ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="w-4 h-4 text-[#FACC15]" />
                        )}
                        एडमिन मोड अनलॉक करें
                      </button>
                    </>
                  )}
                </form>
              )}
            </div>
          )}

          {(errorMsg || externalError) && (
            <div
              role="alert"
              className="max-w-md mx-auto p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-[#B91C1C]"
            >
              {errorMsg || externalError}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
