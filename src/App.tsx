import { useEffect, useState } from 'react';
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
  BOOTSTRAPPED_ADMIN_MOBILE,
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
import { DEFAULT_HERO_BANNER, normalizeMobile, sha256Hex } from './utils/helpers';

const DEFAULT_APP_CONFIG: AppConfig = {
  mandalName: 'ओटला बावसी मित्र मंडल पाटीदार, नयागांव',
  upiId: 'dhuljipatidar@ybl',
  upiRecipient: 'Dhulji Patidar',
  upiRecipientHindi: 'धूलजी पाटीदार',
  monthlyFeeAmount: 201,
  dueDayOfMonth: 10,
  heroBannerUrl: DEFAULT_HERO_BANNER,
};

const DIRECT_SESSION_KEY = 'obmm_direct_session_v1';

interface UnlockedSession {
  role: UserRole;
  memberId: string;
  memberName: string;
  mobile: string;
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
  const [session, setSession] = useState<UnlockedSession | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [bannerPrefill, setBannerPrefill] = useState<BannerPrefill | null>(null);
  const [open201Signal, setOpen201Signal] = useState(0);

  // Firestore Real-Time State
  const [appConfig, setAppConfig] = useState<AppConfig>(DEFAULT_APP_CONFIG);
  const [isSeeded, setIsSeeded] = useState(false);
  const [members, setMembers] = useState<Member[]>([]);
  const [contributions, setContributions] = useState<Contribution[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [notices, setNotices] = useState<Notice[]>([]);
  const [syncError, setSyncError] = useState<string | null>(null);

  // 1. Restore Saved Mobile Session from localStorage & Re-verify in background
  useEffect(() => {
    let active = true;

    const restoreSession = async () => {
      const raw = safeReadStorage(DIRECT_SESSION_KEY);
      if (!raw) {
        if (active) setAuthReady(true);
        return;
      }

      try {
        const parsed = JSON.parse(raw) as Partial<UnlockedSession>;
        const cleanedMobile = normalizeMobile(parsed.mobile || '');
        if (
          !parsed.memberId ||
          !parsed.memberName ||
          (parsed.role !== 'admin' && parsed.role !== 'member') ||
          cleanedMobile.length !== 10
        ) {
          safeRemoveStorage(DIRECT_SESSION_KEY);
          if (active) setAuthReady(true);
          return;
        }

        const restored: UnlockedSession = {
          role: parsed.role,
          memberId: parsed.memberId,
          memberName: parsed.memberName,
          mobile: cleanedMobile,
        };

        if (active) {
          setSession(restored);
          setAuthReady(true);
        }

        // Background check against Firestore when online
        try {
          const mobileHash = await sha256Hex(cleanedMobile);
          const lookupSnap = await getDoc(doc(db, 'member_lookup', mobileHash));
          if (!active) return;

          const isBootstrappedAdmin = cleanedMobile === BOOTSTRAPPED_ADMIN_MOBILE;
          if (!isBootstrappedAdmin && !lookupSnap.metadata.fromCache) {
            if (!lookupSnap.exists() || lookupSnap.data().isActive !== true) {
              safeRemoveStorage(DIRECT_SESSION_KEY);
              setSession(null);
              return;
            }
          }

          if (lookupSnap.exists()) {
            const data = lookupSnap.data();
            const updatedSession: UnlockedSession = {
              role: restored.role === 'admin' && (isBootstrappedAdmin || data.role === 'admin') ? 'admin' : 'member',
              memberId: String(data.memberId || restored.memberId),
              memberName: String(data.name || restored.memberName),
              mobile: cleanedMobile,
            };
            safeWriteStorage(DIRECT_SESSION_KEY, JSON.stringify(updatedSession));
            setSession(updatedSession);
          }
        } catch {
          // Keep cached session if offline
        }
      } catch {
        safeRemoveStorage(DIRECT_SESSION_KEY);
        if (active) setAuthReady(true);
      }
    };

    void restoreSession();

    return () => {
      active = false;
    };
  }, []);

  // 2. Real-Time Firestore Listeners (Strictly gated on unlocked session)
  useEffect(() => {
    if (!authReady || !session) return;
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
  }, [authReady, session]);

  const handleLogout = () => {
    safeRemoveStorage(DIRECT_SESSION_KEY);
    setSession(null);
    setActiveTab('dashboard');
  };

  const handleSwitchRoleLock = () => {
    safeRemoveStorage(DIRECT_SESSION_KEY);
    setSession(null);
    setActiveTab('dashboard');
  };

  const handleUnlockSession = (newSession: UnlockedSession) => {
    safeWriteStorage(DIRECT_SESSION_KEY, JSON.stringify(newSession));
    setSession(newSession);
  };

  const handleCreateThankYouBanner = (prefill: BannerPrefill) => {
    setBannerPrefill(prefill);
    setActiveTab('banner');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FFFBEB] flex flex-col items-center justify-center gap-3 p-4">
        <Loader2 className="w-8 h-8 animate-spin text-[#B91C1C]" />
        <p className="text-sm font-semibold text-[#172554]">
          ओटला बावसी मित्र मंडल पोर्टल लोड हो रहा है...
        </p>
      </div>
    );
  }

  if (!session) {
    return (
      <>
        <AuthGate onUnlockSession={handleUnlockSession} />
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
            adminUid={session.memberId}
            members={members}
            contributions={contributions}
            donations={donations}
            expenses={expenses}
            notices={notices}
            isSeeded={isSeeded}
            onNavigate={(t) => setActiveTab(t)}
            onOpen201Report={() => {
              setOpen201Signal((n) => n + 1);
              setActiveTab('statements');
            }}
          />
        )}

        {activeTab === 'contributions' && (
          <ContributionsTab
            isAdmin={isAdmin}
            adminUid={session.memberId}
            appConfig={appConfig}
            members={members}
            contributions={contributions}
          />
        )}

        {activeTab === 'donations' && (
          <DonationsTab
            isAdmin={isAdmin}
            adminUid={session.memberId}
            appConfig={appConfig}
            donations={donations}
            onCreateThankYouBanner={handleCreateThankYouBanner}
          />
        )}

        {activeTab === 'expenses' && (
          <ExpensesTab
            isAdmin={isAdmin}
            adminUid={session.memberId}
            expenses={expenses}
          />
        )}

        {activeTab === 'banner' && (
          <BannerMakerTab appConfig={appConfig} prefill={bannerPrefill} />
        )}

        {activeTab === 'statements' && (
          <StatementsTab
            isAdmin={isAdmin}
            appConfig={appConfig}
            members={members}
            contributions={contributions}
            donations={donations}
            expenses={expenses}
            open201Signal={open201Signal}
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
