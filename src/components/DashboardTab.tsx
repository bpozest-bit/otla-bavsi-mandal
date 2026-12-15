import React, { useState } from 'react';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  serverTimestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  ArrowUpRight,
  Bell,
  Check,
  Copy,
  Database,
  Landmark,
  Loader2,
  Pin,
  Plus,
  Send,
  Smartphone,
  Trash2,
  Wallet,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AppConfig, Contribution, Donation, Expense, Member, Notice, NoticeCategory } from '../types';
import { formatINR, getTodayDDMMYYYY, isoToDDMMYYYY, ddmmyyyyToIso } from '../utils/helpers';
import { seedInitialMandalData } from '../utils/seedData';
import { HeroBannerCard } from './HeroBannerCard';

interface DashboardTabProps {
  appConfig: AppConfig;
  isAdmin: boolean;
  adminUid: string;
  members: Member[];
  contributions: Contribution[];
  donations: Donation[];
  expenses: Expense[];
  notices: Notice[];
  isSeeded: boolean;
  onNavigate: (tab: 'contributions' | 'donations' | 'expenses' | 'banner' | 'statements' | 'members') => void;
  onOpen201Report?: () => void;
}

export const DashboardTab: React.FC<DashboardTabProps> = ({
  appConfig,
  isAdmin,
  adminUid,
  members,
  contributions,
  donations,
  expenses,
  notices,
  isSeeded,
  onNavigate,
  onOpen201Report,
}) => {
  const [copiedUpi, setCopiedUpi] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [savingNotice, setSavingNotice] = useState(false);

  const [noticeTitle, setNoticeTitle] = useState('');
  const [noticeMessage, setNoticeMessage] = useState('');
  const [noticeDate, setNoticeDate] = useState(getTodayDDMMYYYY());
  const [noticeCategory, setNoticeCategory] = useState<NoticeCategory>('event');
  const [noticePinned, setNoticePinned] = useState(true);

  // Live Financial Calculations
  const paidContributions = contributions.filter((c) => c.status === 'paid');
  const cashContrib = paidContributions
    .filter((c) => c.paymentMode === 'cash')
    .reduce((sum, c) => sum + (c.amount || 0), 0);
  const onlineContrib = paidContributions
    .filter((c) => c.paymentMode === 'online')
    .reduce((sum, c) => sum + (c.amount || 0), 0);

  const moneyDonations = donations.filter((d) => d.donationType === 'money');
  const cashDonations = moneyDonations
    .filter((d) => d.paymentMode === 'cash')
    .reduce((sum, d) => sum + (d.amount || 0), 0);
  const onlineDonations = moneyDonations
    .filter((d) => d.paymentMode === 'online')
    .reduce((sum, d) => sum + (d.amount || 0), 0);

  const cashExpenses = expenses
    .filter((e) => e.paymentMode === 'cash')
    .reduce((sum, e) => sum + (e.amount || 0), 0);
  const onlineExpenses = expenses
    .filter((e) => e.paymentMode === 'online')
    .reduce((sum, e) => sum + (e.amount || 0), 0);

  const totalCashIn = cashContrib + cashDonations;
  const totalOnlineIn = onlineContrib + onlineDonations;
  const totalMoneyIn = totalCashIn + totalOnlineIn;
  const totalExpenses = cashExpenses + onlineExpenses;

  const cashInHand = totalCashIn - cashExpenses;
  const onlineBalance = totalOnlineIn - onlineExpenses;
  const totalNetBalance = totalMoneyIn - totalExpenses;

  const upiPayUrl = `upi://pay?pa=${encodeURIComponent(appConfig.upiId)}&pn=${encodeURIComponent(
    appConfig.upiRecipient
  )}&am=${appConfig.monthlyFeeAmount}&cu=INR&tn=${encodeURIComponent('Otla Bavsi Mitra Mandal')}`;

  const handleCopyUpi = async () => {
    try {
      await navigator.clipboard.writeText(appConfig.upiId);
      setCopiedUpi(true);
      setTimeout(() => setCopiedUpi(false), 2000);
    } catch {
      // Fallback
    }
  };

  const handleSeedSample = async () => {
    setSeeding(true);
    try {
      await seedInitialMandalData(adminUid);
    } finally {
      setSeeding(false);
    }
  };

  const handleAddNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !noticeTitle.trim() || !noticeMessage.trim()) return;
    setSavingNotice(true);
    try {
      await addDoc(collection(db, 'notices'), {
        title: noticeTitle.trim(),
        message: noticeMessage.trim(),
        eventDate: noticeDate.trim(),
        category: noticeCategory,
        isPinned: noticePinned,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNoticeTitle('');
      setNoticeMessage('');
      setNoticeDate(getTodayDDMMYYYY());
      setShowNoticeModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, 'notices');
    } finally {
      setSavingNotice(false);
    }
  };

  const handleDeleteNotice = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'notices', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `notices/${id}`);
    }
  };

  const handleTogglePinNotice = async (notice: Notice) => {
    if (!isAdmin) return;
    try {
      await updateDoc(doc(db, 'notices', notice.id), {
        isPinned: !notice.isPinned,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `notices/${notice.id}`);
    }
  };

  return (
    <div className="space-y-6">
      {/* 1. Permanent Hero Banner */}
      <HeroBannerCard
        bannerUrl={appConfig.heroBannerUrl}
        isAdmin={isAdmin}
        appConfig={appConfig}
      />

      {/* Optional First-Time Admin Quick Seed Banner */}
      {isAdmin && !isSeeded && members.length === 0 && (
        <div className="bg-white border border-[#D4AF37] rounded-2xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-sm">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#172554]">
              प्रारंभिक डेटा सेटअप (Optional Sample Data)
            </h2>
            <p className="text-sm text-stone-600">
              डैशबोर्ड तुरंत देखने के लिए नयागांव के उदाहरण सदस्य, ₹201 योगदान, दान और खर्च लोड करें, या "सदस्य" टैब से सीधे नए सदस्य जोड़ें।
            </p>
          </div>
          <button
            type="button"
            onClick={handleSeedSample}
            disabled={seeding}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] transition-colors cursor-pointer shrink-0 min-h-[44px]"
          >
            {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
            नमूना डेटा लोड करें
          </button>
        </div>
      )}

      {/* 2. Three Real-Time Financial Balance Cards */}
      <section aria-label="लाइव फंड बैलेंस">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              मंडल लाइव कोष विवरण
            </h2>
            <span className="text-xs text-stone-500">
              कुल आवक {formatINR(totalMoneyIn)} · कुल खर्च {formatINR(totalExpenses)}
            </span>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={() => (onOpen201Report ? onOpen201Report() : onNavigate('statements'))}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Send className="w-3.5 h-3.5 text-[#FACC15]" />
              Send Monthly 201 Report
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Total Net Balance */}
          <div className="bg-gradient-to-br from-[#172554] to-[#1E3A8A] text-white rounded-2xl p-5 shadow-sm border border-[#1E3A8A]">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-medium text-blue-100">
                कुल बचा हुआ फंड (Total Net Balance)
              </span>
              <Landmark className="w-5 h-5 text-[#FACC15]" />
            </div>
            <div className="mt-3 text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[#FACC15]">
              {formatINR(totalNetBalance)}
            </div>
            <div className="mt-3 pt-3 border-t border-white/15 flex items-center justify-between text-xs text-blue-100">
              <span>आवक: {formatINR(totalMoneyIn)}</span>
              <span>खर्च: {formatINR(totalExpenses)}</span>
            </div>
          </div>

          {/* Card 2: Cash in Hand */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#D4AF37]/50">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-stone-600">
                हाथ में नकद (Cash in Hand)
              </span>
              <Wallet className="w-5 h-5 text-[#B91C1C]" />
            </div>
            <div className="mt-3 text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[#172554]">
              {formatINR(cashInHand)}
            </div>
            <div className="mt-3 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span>नकद आवक: {formatINR(totalCashIn)}</span>
              <span>नकद खर्च: {formatINR(cashExpenses)}</span>
            </div>
          </div>

          {/* Card 3: Online UPI Balance */}
          <div className="bg-white rounded-2xl p-5 shadow-sm border border-[#D4AF37]/50">
            <div className="flex items-center justify-between">
              <span className="text-xs sm:text-sm font-semibold text-stone-600">
                ऑनलाइन / बैंक बैलेंस (Online UPI)
              </span>
              <Smartphone className="w-5 h-5 text-[#1E3A8A]" />
            </div>
            <div className="mt-3 text-3xl sm:text-4xl font-bold font-mono-num tracking-tight text-[#172554]">
              {formatINR(onlineBalance)}
            </div>
            <div className="mt-3 pt-3 border-t border-stone-100 flex items-center justify-between text-xs text-stone-500">
              <span>ऑनलाइन आवक: {formatINR(totalOnlineIn)}</span>
              <span>ऑनलाइन खर्च: {formatINR(onlineExpenses)}</span>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Quick UPI Payment Box + Notice Board Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Quick UPI Payment Box */}
        <section
          aria-label="त्वरित UPI भुगतान"
          className="lg:col-span-5 bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base sm:text-lg font-bold text-[#172554]">
                त्वरित UPI भुगतान (Quick UPI)
              </h2>
              <p className="text-xs text-stone-500 mt-0.5">
                मासिक ₹{appConfig.monthlyFeeAmount} सहयोग एवं विशेष भेंट हेतु
              </p>
            </div>
            <span className="text-xs font-semibold text-[#B91C1C]">
              देय: हर माह {appConfig.dueDayOfMonth} तारीख से पहले
            </span>
          </div>

          <div className="bg-[#FDF9F0] border border-[#D4AF37]/50 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-stone-600">प्राप्तकर्ता:</span>
              <span className="font-bold text-[#172554]">
                {appConfig.upiRecipient} ({appConfig.upiRecipientHindi})
              </span>
            </div>
            <div className="flex items-center justify-between text-sm gap-2">
              <span className="text-stone-600 shrink-0">UPI ID:</span>
              <span className="font-mono-num font-bold text-[#B91C1C] truncate">
                {appConfig.upiId}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleCopyUpi}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-stone-300 bg-white text-stone-800 text-sm font-semibold hover:bg-stone-50 transition-colors cursor-pointer whitespace-nowrap"
            >
              {copiedUpi ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  Copied!
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  Copy UPI
                </>
              )}
            </button>
            <a
              href={upiPayUrl}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] transition-colors whitespace-nowrap"
            >
              Pay Now
              <ArrowUpRight className="w-4 h-4 text-[#FACC15]" />
            </a>
          </div>

          {/* Quick Jump Shortcuts */}
          <div className="pt-3 border-t border-stone-100 grid grid-cols-2 gap-2 text-xs font-semibold">
            <button
              type="button"
              onClick={() => onNavigate('contributions')}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-stone-50 hover:bg-stone-100 text-[#172554] text-left transition-colors cursor-pointer"
            >
              मासिक ₹201 रजिस्टर →
            </button>
            <button
              type="button"
              onClick={() => onNavigate('banner')}
              className="min-h-[40px] px-3 py-2 rounded-lg bg-stone-50 hover:bg-stone-100 text-[#B91C1C] text-left transition-colors cursor-pointer"
            >
              आभार बैनर बनाएं →
            </button>
          </div>
        </section>

        {/* Upcoming Events & Notice Board */}
        <section
          aria-label="सूचना पट्ट एवं आगामी कार्यक्रम"
          className="lg:col-span-7 bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#B91C1C]" />
              <h2 className="text-base sm:text-lg font-bold text-[#172554]">
                आगामी कार्यक्रम एवं सूचना पट्ट
              </h2>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => setShowNoticeModal(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                नई सूचना जोड़ें
              </button>
            )}
          </div>

          {notices.length === 0 ? (
            <div className="py-10 text-center text-sm text-stone-500 bg-[#FDF9F0] rounded-xl border border-dashed border-stone-200">
              अभी कोई सूचना या आगामी कार्यक्रम दर्ज नहीं है।
            </div>
          ) : (
            <div className="divide-y divide-stone-100">
              {notices.map((n) => (
                <article key={n.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-sm sm:text-base font-bold text-[#172554]">
                        {n.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <span>
                          {n.category === 'event'
                            ? 'आगामी कार्यक्रम'
                            : n.category === 'urgent'
                            ? 'अत्यावश्यक सूचना'
                            : 'सामान्य सूचना'}
                        </span>
                        {n.eventDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono-num">{n.eventDate}</span>
                          </>
                        )}
                        {n.isPinned && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-[#B91C1C] font-semibold">पिन किया गया</span>
                          </>
                        )}
                      </div>
                    </div>

                    {isAdmin && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleTogglePinNotice(n)}
                          title="पिन बदलें"
                          className={`min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer ${
                            n.isPinned ? 'text-[#B91C1C]' : 'text-stone-400'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteNotice(n.id)}
                          title="हटाएं"
                          className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-stone-400 hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-sm text-stone-700 leading-relaxed whitespace-pre-line">
                    {n.message}
                  </p>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Add Notice Modal (Admin) */}
      {showNoticeModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172554]">नई सूचना / कार्यक्रम जोड़ें</h3>
              <button
                type="button"
                onClick={() => setShowNoticeModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleAddNotice} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-stone-700 mb-1">शीर्षक</label>
                <input
                  type="text"
                  maxLength={140}
                  value={noticeTitle}
                  onChange={(e) => setNoticeTitle(e.target.value)}
                  placeholder="जैसे: पूर्णिमा महाआरती एवं भजन संध्या"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-sm font-semibold text-stone-700 mb-1">प्रकार</label>
                  <select
                    value={noticeCategory}
                    onChange={(e) => setNoticeCategory(e.target.value as NoticeCategory)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  >
                    <option value="event">आगामी कार्यक्रम</option>
                    <option value="notice">सामान्य सूचना</option>
                    <option value="urgent">अत्यावश्यक</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-stone-700 mb-1">
                    दिनांक (DD/MM/YYYY)
                  </label>
                  <input
                    type="date"
                    value={ddmmyyyyToIso(noticeDate)}
                    onChange={(e) => setNoticeDate(isoToDDMMYYYY(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-stone-700 mb-1">संदेश विवरण</label>
                <textarea
                  rows={4}
                  maxLength={1000}
                  value={noticeMessage}
                  onChange={(e) => setNoticeMessage(e.target.value)}
                  placeholder="कार्यक्रम का समय, स्थान एवं विस्तृत जानकारी..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                  required
                />
              </div>

              <label className="flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={noticePinned}
                  onChange={(e) => setNoticePinned(e.target.checked)}
                  className="w-4 h-4 accent-[#B91C1C]"
                />
                सबसे ऊपर पिन करें
              </label>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNoticeModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={savingNotice}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] cursor-pointer"
                >
                  {savingNotice && <Loader2 className="w-4 h-4 animate-spin" />}
                  प्रकाशित करें
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
