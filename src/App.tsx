import { useEffect, useState } from 'react';
import { getRedirectResult, onAuthStateChanged, signOut, User } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
} from 'firebase/firestore';
import {
  Award,
  FileBarChart2,
  HeartHandshake,
  Home,
  IndianRupee,
  Loader2,
  Lock,
  LogOut,
  Receipt,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { AuthGate } from './components/AuthGate';
import { BannerMakerTab } from './components/BannerMakerTab';
import { ContributionsTab } from './components/ContributionsTab';
import { DashboardTab } from './components/DashboardTab';
import { DonationsTab } from './components/DonationsTab';
import { ExpensesTab } from './components/ExpensesTab';
import { MembersAndSettingsTab } from './components/MembersAndSettingsTab';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { ShareAppButton } from './components/ShareAppButton';
import { StatementsTab } from './components/StatementsTab';
import {
  auth,
  authPersistenceReady,
  BOOTSTRAPPED_ADMIN_EMAIL,
  db,
  handleFirestoreError,
  OperationType,
} from './firebase';
import {
  ActiveTab,
  AppConfig,
  BannerPrefill,
  Contribution,
  Donation,
  Expense,
  Member,
  Notice,
  UserRole,
} from './types';
import { DEFAULT_HERO_BANNER } from './utils/helpers';

const DEFAULT_APP_CONFIG: AppConfig = {
  mandalName: 'ओटला बावसी मित्र मंडल पाटीदार, नयागांव',
  upiId: 'dhuljipatidar@ybl',
  upiRecipient: 'Dhulji Patidar',
  upiRecipientHindi: 'धूलजी पाटीदार',
  monthlyFeeAmount: 201,
  dueDayOfMonth: 10,
  heroBannerUrl: DEFAULT_HERO_BANNER,
};

interface UnlockedSession {
  role: UserRole;
  memberId: string;
  memberName: string;
  mobile?: string;
}

function safeReadStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeWriteStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function safeRemoveStorage(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [isAuthorizedAdminAccount, setIsAuthorizedAdminAccount] = useState(false);
  const [session, setSession] = useState<UnlockedSession | null>(null);
  const [checkingExistingSession, setCheckingExistingSession] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [bannerPrefill, setBannerPrefill] = useState<BannerPrefill | null>(null);

  // Firestore Real-Time State
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [isSeeded, setIsSeeded] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  // 1. Auth Readiness Gate (with browserLocalPersistence + getRedirectResult for mobile PWA)
  useEffect(() => {
    let active = true;
    let unsubscribeAuth: (() => void) | undefined;

    const initAuth = async () => {
      await authPersistenceReady;
      try {
        const redirectResult = await getRedirectResult(auth);
        if (active && redirectResult?.user) {
          setAuthError(null);
        }
      } catch (err: unknown) {
        if (active) {
          const code = (err as { code?: string })?.code || '';
          if (code === 'auth/unauthorized-domain') {
            setAuthError(
              'यह डोमेन Firebase Authorized Domains में जुड़ा नहीं है। कृपया Firebase Console में इस डोमेन को जोड़ें।'
            );
          } else if (
            code !== 'auth/popup-closed-by-user' &&
            code !== 'auth/cancelled-popup-request'
          ) {
            setAuthError(
              err instanceof Error ? `Google साइन-इन त्रुटि: ${err.message}` : 'साइन-इन विफल रहा।'
            );
          }
        }
      }

      if (!active) return;

      unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
        if (!active) return;
        setFirebaseUser(user);
        if (!user || !user.emailVerified) {
          setIsAuthorizedAdminAccount(false);
          setSession(null);
          setAuthReady(true);
          return;
        }

        setAuthError(null);
        setCheckingExistingSession(true);
        try {
          const isBootstrapped = user.email === BOOTSTRAPPED_ADMIN_EMAIL;
          let isListedAdmin = false;
          if (!isBootstrapped) {
            try {
              const admSnap = await getDoc(doc(db, 'admins', user.uid));
              isListedAdmin = admSnap.exists();
            } catch {
              isListedAdmin = false;
            }
          }
          const authorizedAdmin = isBootstrapped || isListedAdmin;
          if (!active) return;
          setIsAuthorizedAdminAccount(authorizedAdmin);

          const adminUnlockedFlag = safeReadStorage(`obmm_admin_unlocked_${user.uid}`) === '1';
          if (authorizedAdmin && adminUnlockedFlag) {
            const adminSession: UnlockedSession = {
              role: 'admin',
              memberId: 'admin_root',
              memberName: user.displayName || 'मंडल एडमिन (धूलजी पाटीदार)',
            };
            safeWriteStorage(`obmm_session_${user.uid}`, JSON.stringify(adminSession));
            if (active) setSession(adminSession);
            return;
          }

          // Restore verified member session if present
          try {
            const sessSnap = await getDoc(doc(db, 'user_sessions', user.uid));
            if (sessSnap.exists()) {
              const sData = sessSnap.data();
              const lookupSnap = await getDoc(
                doc(db, 'member_lookup', String(sData.mobileHash || ''))
              );
              if (lookupSnap.exists() && lookupSnap.data().isActive === true) {
                const memberSession: UnlockedSession = {
                  role: 'member',
                  memberId: String(lookupSnap.data().memberId),
                  memberName: String(lookupSnap.data().name),
                };
                safeWriteStorage(`obmm_session_${user.uid}`, JSON.stringify(memberSession));
                if (active) setSession(memberSession);
                return;
              } else {
                safeRemoveStorage(`obmm_session_${user.uid}`);
              }
            }
          } catch {
            // Offline fallback when mobile PWA reloads without network
            const cachedRaw = safeReadStorage(`obmm_session_${user.uid}`);
            if (cachedRaw) {
              try {
                const parsed = JSON.parse(cachedRaw) as UnlockedSession;
                if (
                  parsed &&
                  parsed.memberId &&
                  (parsed.role === 'member' || (parsed.role === 'admin' && adminUnlockedFlag))
                ) {
                  if (active) setSession(parsed);
                  return;
                }
              } catch {
                // Ignore invalid cache
              }
            }
          }
        } finally {
          if (active) {
            setCheckingExistingSession(false);
            setAuthReady(true);
          }
        }
      });
    };

    void initAuth();

    return () => {
      active = false;
      unsubscribeAuth?.();
    };
  }, []);

  // 2. Real-Time Firestore Listeners (Strictly gated on authenticated & unlocked session)
  useEffect(() => {
    if (!authReady || !firebaseUser || !session) return;
    setSyncError(null);

    const reportSnapshotError = (err: unknown, op: OperationType, path: string) => {
      try {
        handleFirestoreError(err, op, path);
      } catch (wrapped) {
        const msg = wrapped instanceof Error ? wrapped.message : String(err);
        setSyncError(`डेटा लोड करने में समस्या (${path}): ${msg}`);
      }
    };

    const unsubConfig = onSnapshot(
      doc(db, 'settings', 'app_config'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AppConfig>;
          setAppConfig({
            ...DEFAULT_APP_CONFIG,
            ...data,
            heroBannerUrl: data.heroBannerUrl || DEFAULT_HERO_BANNER,
          });
        }
      },
      (err) => reportSnapshotError(err, OperationType.GET, 'settings/app_config')
    );

    const unsubSeed = onSnapshot(
      doc(db, 'settings', 'seed_status'),
      (snap) => {
        setIsSeeded(snap.exists() && snap.data()?.seeded === true);
      },
      (err) => reportSnapshotError(err, OperationType.GET, 'settings/seed_status')
    );

    const unsubMembers = onSnapshot(
      query(collection(db, 'members'), limit(500)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Member, 'id'>),
        }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'hi'));
        setMembers(list);
      },
      (err) => reportSnapshotError(err, OperationType.LIST, 'members')
    );

    const unsubContribs = onSnapshot(
      query(collection(db, 'contributions'), limit(500)),
      (snap) => {
        setContributions(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Contribution, 'id'>) }))
        );
      },
      (err) => reportSnapshotError(err, OperationType.LIST, 'contributions')
    );

    const unsubDonations = onSnapshot(
      query(collection(db, 'donations'), limit(500)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Donation, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setDonations(list);
      },
      (err) => reportSnapshotError(err, OperationType.LIST, 'donations')
    );

    const unsubExpenses = onSnapshot(
      query(collection(db, 'expenses'), limit(500)),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Expense, 'id'>),
        }));
        list.sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
        setExpenses(list);
      },
      (err) => reportSnapshotError(err, OperationType.LIST, 'expenses')
    );

    const unsubNotices = onSnapshot(
      query(collection(db, 'notices'), limit(100)),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Notice, 'id'>) }));
        list.sort((a, b) => {
          const pinDiff = Number(Boolean(b.isPinned)) - Number(Boolean(a.isPinned));
          if (pinDiff !== 0) return pinDiff;
          return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
        });
        setNotices(list);
      },
      (err) => reportSnapshotError(err, OperationType.LIST, 'notices')
    );

    return () => {
      unsubConfig();
      unsubSeed();
      unsubMembers();
      unsubContribs();
      unsubDonations();
      unsubExpenses();
      unsubNotices();
    };
  }, [authReady, firebaseUser, session]);

  const handleLogout = async () => {
    if (firebaseUser) {
      safeRemoveStorage(`obmm_admin_unlocked_${firebaseUser.uid}`);
      safeRemoveStorage(`obmm_session_${firebaseUser.uid}`);
    }
    setSession(null);
    setActiveTab('dashboard');
    await signOut(auth);
  };

  const handleSwitchRoleLock = () => {
    if (firebaseUser) {
      safeRemoveStorage(`obmm_admin_unlocked_${firebaseUser.uid}`);
    }
    setSession(null);
    setActiveTab('dashboard');
  };

  const handleUnlockSession = (newSession: UnlockedSession) => {
    if (firebaseUser) {
      safeWriteStorage(`obmm_session_${firebaseUser.uid}`, JSON.stringify(newSession));
      if (newSession.role === 'admin') {
        safeWriteStorage(`obmm_admin_unlocked_${firebaseUser.uid}`, '1');
      } else {
        safeRemoveStorage(`obmm_admin_unlocked_${firebaseUser.uid}`);
      }
    }
    setSession(newSession);
  };

  const handleCreateThankYouBanner = (prefill: BannerPrefill) => {
    setBannerPrefill(prefill);
    setActiveTab('banner');
  };

  if (!authReady || checkingExistingSession) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] flex flex-col items-center justify-center gap-3 p-4">
        <Loader2 className="w-8 h-8 animate-spin text-[#B91C1C]" />
        <p className="text-sm font-semibold text-[#172554]">
          ओटला बावसी मित्र मंडल पोर्टल लोड हो रहा है...
        </p>
      </div>
    );
  }

  if (!firebaseUser || !session) {
    return (
      <>
        <AuthGate
          firebaseUser={firebaseUser}
          isAuthorizedAdminAccount={isAuthorizedAdminAccount}
          externalError={authError}
          onUnlockSession={handleUnlockSession}
        />
        <OfflineIndicator />
      </>
    );
  }

  const isAdmin = session.role === 'admin';

  const navItems: { id: ActiveTab; label: string; shortLabel: string; icon: typeof Home }[] = [
    { id: 'dashboard', label: 'होम डैशबोर्ड', shortLabel: 'होम', icon: Home },
    { id: 'contributions', label: `मासिक ₹${appConfig.monthlyFeeAmount}`, shortLabel: `₹${appConfig.monthlyFeeAmount}`, icon: IndianRupee },
    { id: 'donations', label: 'विशेष दान', shortLabel: 'दान', icon: HeartHandshake },
    { id: 'expenses', label: 'खर्च विवरण', shortLabel: 'खर्च', icon: Receipt },
    { id: 'banner', label: 'आभार बैनर', shortLabel: 'बैनर', icon: Award },
    { id: 'statements', label: 'रिपोर्ट', shortLabel: 'रिपोर्ट', icon: FileBarChart2 },
    { id: 'members', label: 'सदस्य', shortLabel: 'सदस्य', icon: Users },
  ];

  return (
    <div className="min-h-screen bg-[#FFFBEB] text-[#1C1917] pb-20 md:pb-8">
      {/* Top Navigation Bar (3-zone contract) */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#D4AF37]/60 shadow-xs">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-8">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className="text-sm sm:text-lg font-extrabold tracking-tight text-[#B91C1C] truncate min-w-0 cursor-pointer text-left"
          >
            ॐ ओटला बावसी मित्र मंडल
          </button>

          {/* Zone 2: Desktop Single-Line Nav Links */}
          <nav className="hidden lg:flex items-center gap-5 text-sm font-semibold text-stone-600">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  activeTab === item.id
                    ? 'text-[#B91C1C] border-[#B91C1C]'
                    : 'border-transparent hover:text-[#172554]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zone 3: PWA Install + Share + Role / Sign-Out Action */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <PWAInstallButton />
            <ShareAppButton variant="header" />

            {isAdmin && (
              <button
                type="button"
                onClick={handleSwitchRoleLock}
                title="एडमिन लॉक करें / भूमिका बदलें"
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-[#FACC15]" />
                एडमिन
                <Lock className="w-3 h-3 opacity-80" />
              </button>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="लॉगआउट"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 bg-white text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">लॉगआउट</span>
            </button>
          </div>
        </div>

        {/* Tablet Secondary Tab Strip (between md and lg) */}
        <div className="hidden md:flex lg:hidden items-center gap-1 px-4 py-1.5 bg-[#FEF9E7] border-t border-[#D4AF37]/30 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setActiveTab(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === item.id
                  ? 'bg-[#B91C1C] text-white'
                  : 'text-stone-700 hover:bg-white'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-3 sm:px-6 py-4 sm:py-6">
        {/* Session Role Context Line */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-xs text-stone-600">
          <span>
            स्वागत है, <strong className="text-[#172554]">{session.memberName}</strong> ·{' '}
            {isAdmin ? 'पूर्ण एडमिन अधिकार (Admin Mode)' : 'सदस्य दृश्य मोड (View-Only + बैनर मेकर)'}
          </span>
          {isAuthorizedAdminAccount && !isAdmin && (
            <button
              type="button"
              onClick={handleSwitchRoleLock}
              className="text-[#B91C1C] font-semibold underline cursor-pointer"
            >
              एडमिन पिन से अनलॉक करें
            </button>
          )}
        </div>

        {syncError && (
          <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs sm:text-sm font-medium text-[#B91C1C] flex items-center justify-between gap-2">
            <span className="break-words">{syncError}</span>
            <button
              type="button"
              onClick={() => setSyncError(null)}
              className="px-2.5 py-1 rounded-lg bg-white border border-red-200 text-xs font-semibold shrink-0 cursor-pointer"
            >
              बंद करें
            </button>
          </div>
        )}

        {activeTab === 'dashboard' && (
          <DashboardTab
            appConfig={appConfig}
            isAdmin={isAdmin}
            adminUid={firebaseUser.uid}
            members={members}
            contributions={contributions}
            donations={donations}
            expenses={expenses}
            notices={notices}
            isSeeded={isSeeded}
            onNavigate={(t) => setActiveTab(t)}
          />
        )}

        {activeTab === 'contributions' && (
          <ContributionsTab
            isAdmin={isAdmin}
            adminUid={firebaseUser.uid}
            appConfig={appConfig}
            members={members}
            contributions={contributions}
          />
        )}

        {activeTab === 'donations' && (
          <DonationsTab
            isAdmin={isAdmin}
            adminUid={firebaseUser.uid}
            appConfig={appConfig}
            donations={donations}
            onCreateThankYouBanner={handleCreateThankYouBanner}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab
            isAdmin={isAdmin}
            adminUid={firebaseUser.uid}
            expenses={expenses}
          />
        )}

        {activeTab === 'banner' && (
          <BannerMakerTab appConfig={appConfig} prefill={bannerPrefill} />
        )}

        {activeTab === 'statements' && (
          <StatementsTab
            appConfig={appConfig}
            members={members}
            contributions={contributions}
            donations={donations}
            expenses={expenses}
          />
        )}

        {activeTab === 'members' && (
          <MembersAndSettingsTab
            isAdmin={isAdmin}
            appConfig={appConfig}
            members={members}
          />
        )}
      </main>

      {/* Mobile Bottom Tab Bar (Compact <= 64px height to respect 15% sticky cap) */}
      <nav
        aria-label="मोबाइल नेविगेशन"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#D4AF37]/60 shadow-lg"
      >
        <div className="grid grid-cols-7 items-center h-15">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 px-0.5 transition-colors cursor-pointer ${
                  isActive ? 'text-[#B91C1C]' : 'text-stone-500'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="text-[10px] font-bold leading-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
