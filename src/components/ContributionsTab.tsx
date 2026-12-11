import React, { useMemo, useState } from 'react';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { CheckCircle2, Clock, Edit3, Loader2, MessageCircle, Search, X } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AppConfig, Contribution, Member, PaymentMode } from '../types';
import {
  buildWhatsAppUrl,
  ddmmyyyyToIso,
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  getPaymentModeLabel,
  getRecentMonthKeys,
  getTodayDDMMYYYY,
  isoToDDMMYYYY,
} from '../utils/helpers';

interface ContributionsTabProps {
  isAdmin: boolean;
  adminUid: string;
  appConfig: AppConfig;
  members: Member[];
  contributions: Contribution[];
}

export const ContributionsTab: React.FC<ContributionsTabProps> = ({
  isAdmin,
  adminUid,
  appConfig,
  members,
  contributions,
}) => {
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'pending'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [editingMember, setEditingMember] = useState<Member | null>(null);

  const [editStatus, setEditStatus] = useState<'paid' | 'pending'>('paid');
  const [editMode, setEditMode] = useState<PaymentMode>('online');
  const [editDate, setEditDate] = useState(getTodayDDMMYYYY());
  const [editNotes, setEditNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [waLoadingId, setWaLoadingId] = useState<string | null>(null);

  const monthOptions = useMemo(() => getRecentMonthKeys(18), []);

  const rows = useMemo(() => {
    const mapByMember = new Map<string, Contribution>();
    contributions
      .filter((c) => c.monthKey === selectedMonth)
      .forEach((c) => mapByMember.set(c.memberId, c));

    const activeMembers = members.filter((m) => m.isActive || mapByMember.has(m.id));
    return activeMembers
      .map((member) => {
        const existing = mapByMember.get(member.id);
        return {
          member,
          record: existing,
          status: existing?.status || 'pending',
          paymentMode: existing?.paymentMode || 'none',
          paymentDate: existing?.paymentDate || '',
          amount: existing?.amount || appConfig.monthlyFeeAmount,
        };
      })
      .filter((row) => {
        if (statusFilter !== 'all' && row.status !== statusFilter) return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return (
            row.member.name.toLowerCase().includes(q) ||
            row.member.village.toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [members, contributions, selectedMonth, statusFilter, searchQuery, appConfig.monthlyFeeAmount]);

  const monthStats = useMemo(() => {
    const monthContribs = contributions.filter((c) => c.monthKey === selectedMonth);
    const paidList = monthContribs.filter((c) => c.status === 'paid');
    const paidIds = new Set(paidList.map((c) => c.memberId));
    const activeCount = members.filter((m) => m.isActive).length;
    const paidCount = paidList.length;
    const pendingCount = Math.max(0, activeCount - members.filter((m) => m.isActive && paidIds.has(m.id)).length);
    const cashSum = paidList
      .filter((c) => c.paymentMode === 'cash')
      .reduce((s, c) => s + (c.amount || 0), 0);
    const onlineSum = paidList
      .filter((c) => c.paymentMode === 'online')
      .reduce((s, c) => s + (c.amount || 0), 0);
    return {
      paidCount,
      pendingCount,
      totalCollected: cashSum + onlineSum,
      cashSum,
      onlineSum,
    };
  }, [contributions, members, selectedMonth]);

  const openEditModal = (member: Member, existing?: Contribution) => {
    if (!isAdmin) return;
    setEditingMember(member);
    setEditStatus(existing?.status || 'paid');
    setEditMode(
      existing?.paymentMode === 'cash' || existing?.paymentMode === 'online'
        ? existing.paymentMode
        : 'online'
    );
    setEditDate(existing?.paymentDate || getTodayDDMMYYYY());
    setEditNotes(existing?.notes || '');
  };

  const handleSaveContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !editingMember) return;
    setSaving(true);
    const docId = `${selectedMonth}_${editingMember.id}`;
    try {
      const existing = contributions.find((c) => c.id === docId);
      await setDoc(
        doc(db, 'contributions', docId),
        {
          memberId: editingMember.id,
          memberName: editingMember.name,
          village: editingMember.village,
          monthKey: selectedMonth,
          amount: appConfig.monthlyFeeAmount,
          status: editStatus,
          paymentMode: editStatus === 'paid' ? editMode : 'none',
          paymentDate: editStatus === 'paid' ? editDate : '',
          receiverName: appConfig.upiRecipientHindi,
          notes: editNotes.trim(),
          updatedBy: adminUid,
          createdAt: existing?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setEditingMember(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `contributions/${docId}`);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickToggle = async (member: Member, existing?: Contribution) => {
    if (!isAdmin) return;
    const nextStatus = existing?.status === 'paid' ? 'pending' : 'paid';
    const docId = `${selectedMonth}_${member.id}`;
    try {
      await setDoc(
        doc(db, 'contributions', docId),
        {
          memberId: member.id,
          memberName: member.name,
          village: member.village,
          monthKey: selectedMonth,
          amount: appConfig.monthlyFeeAmount,
          status: nextStatus,
          paymentMode: nextStatus === 'paid' ? (existing?.paymentMode && existing.paymentMode !== 'none' ? existing.paymentMode : 'cash') : 'none',
          paymentDate: nextStatus === 'paid' ? (existing?.paymentDate || getTodayDDMMYYYY()) : '',
          receiverName: appConfig.upiRecipientHindi,
          notes: existing?.notes || '',
          updatedBy: adminUid,
          createdAt: existing?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `contributions/${docId}`);
    }
  };

  const handleSendWhatsAppReceipt = async (member: Member, record: Contribution) => {
    if (!isAdmin) return;
    setWaLoadingId(member.id);
    try {
      let mobile = '';
      try {
        const contactSnap = await getDoc(doc(db, 'members', member.id, 'private', 'contact'));
        if (contactSnap.exists()) {
          mobile = String(contactSnap.data().mobile || '');
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `members/${member.id}/private/contact`);
      }

      const monthText = formatMonthLabel(record.monthKey);
      const modeText = getPaymentModeLabel(record.paymentMode);
      const msg = [
        `🙏 *ओटला बावसी मित्र मंडल पाटीदार, नयागांव* 🙏`,
        ``,
        `✅ *मासिक सहयोग रसीद*`,
        `सदस्य नाम: *${member.name}* (${member.village})`,
        `माह: *${monthText}*`,
        `सहयोग राशि: *₹${record.amount}*`,
        `भुगतान माध्यम: *${modeText}*`,
        `भुगतान दिनांक: *${record.paymentDate || getTodayDDMMYYYY()}*`,
        `प्राप्तकर्ता: *${record.receiverName || appConfig.upiRecipientHindi}*`,
        ``,
        `ओटला बावसी की कृपा आप पर सदा बनी रहे। धन्यवाद! 🙏`,
      ].join('\n');

      const waUrl = buildWhatsAppUrl(mobile, msg);
      window.location.assign(waUrl);
    } finally {
      setWaLoadingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Month Selector */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              मासिक ₹{appConfig.monthlyFeeAmount} सहयोग रजिस्टर
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              प्रत्येक माह की {appConfig.dueDayOfMonth} तारीख से पहले जमा करना अनिवार्य है · प्राप्तकर्ता: {appConfig.upiRecipientHindi}
            </p>
          </div>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="माह चुनें"
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-[#FDF9F0] text-sm font-semibold text-[#172554] focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          >
            {monthOptions.map((mk) => (
              <option key={mk} value={mk}>
                {formatMonthLabel(mk)}
              </option>
            ))}
          </select>
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-stone-100">
          <div className="p-3 rounded-xl bg-[#FDF9F0] border border-[#D4AF37]/30">
            <p className="text-xs text-stone-500">मासिक संग्रह ({formatMonthLabel(selectedMonth)})</p>
            <p className="text-lg sm:text-xl font-bold font-mono-num text-[#172554] mt-0.5">
              {formatINR(monthStats.totalCollected)}
            </p>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/70 border border-emerald-200">
            <p className="text-xs text-emerald-800">जमा सदस्य (Paid)</p>
            <p className="text-lg sm:text-xl font-bold font-mono-num text-emerald-700 mt-0.5">
              {monthStats.paidCount} सदस्य
            </p>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200">
            <p className="text-xs text-amber-800">बाकी सदस्य (Pending)</p>
            <p className="text-lg sm:text-xl font-bold font-mono-num text-amber-700 mt-0.5">
              {monthStats.pendingCount} सदस्य
            </p>
          </div>
          <div className="p-3 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-500">नकद / ऑनलाइन विभाजन</p>
            <p className="text-sm font-bold font-mono-num text-[#172554] mt-1">
              नकद {formatINR(monthStats.cashSum)} · UPI {formatINR(monthStats.onlineSum)}
            </p>
          </div>
        </div>

        {/* Search & Segmented Status Filter */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="सदस्य या गाँव का नाम खोजें..."
              className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
            />
          </div>
          <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl shrink-0">
            {(['all', 'paid', 'pending'] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  statusFilter === st
                    ? 'bg-white text-[#172554] shadow-sm'
                    : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                {st === 'all' ? 'सभी' : st === 'paid' ? 'जमा (Paid)' : 'बाकी (Pending)'}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Member List Table (Desktop) & Cards (Mobile) */}
      {members.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
          अभी कोई सदस्य पंजीकृत नहीं है। {isAdmin ? '"सदस्य" टैब में जाकर सदस्य जोड़ें।' : ''}
        </div>
      ) : rows.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-8 text-center text-sm text-stone-500">
          खोज या फ़िल्टर के अनुसार कोई सदस्य नहीं मिला।
        </div>
      ) : (
        <div className="bg-white border border-[#D4AF37]/50 rounded-2xl overflow-hidden shadow-sm">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDF9F0] border-b border-stone-200 text-xs font-semibold text-stone-600">
                  <th className="py-3.5 px-4">सदस्य नाम एवं गाँव</th>
                  <th className="py-3.5 px-4">स्थिति</th>
                  <th className="py-3.5 px-4">माध्यम</th>
                  <th className="py-3.5 px-4">दिनांक</th>
                  <th className="py-3.5 px-4 text-right">राशि</th>
                  {isAdmin && <th className="py-3.5 px-4 text-right">एडमिन कार्य</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {rows.map(({ member, record, status, paymentMode, paymentDate, amount }) => (
                  <tr key={member.id} className="hover:bg-stone-50/70 transition-colors">
                    <td className="py-3 px-4">
                      <div className="font-semibold text-[#172554]">{member.name}</div>
                      <div className="text-xs text-stone-500">{member.village}</div>
                    </td>
                    <td className="py-3 px-4">
                      {status === 'paid' ? (
                        <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold text-xs">
                          <CheckCircle2 className="w-4 h-4" />
                          जमा (Paid)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-amber-700 font-semibold text-xs">
                          <Clock className="w-4 h-4" />
                          बाकी (Pending)
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs font-medium text-stone-700">
                      {status === 'paid' ? getPaymentModeLabel(paymentMode) : '—'}
                    </td>
                    <td className="py-3 px-4 text-xs font-mono-num text-stone-700">
                      {status === 'paid' ? paymentDate || '—' : '—'}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-[#172554]">
                      {formatINR(amount)}
                    </td>
                    {isAdmin && (
                      <td className="py-3 px-4">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => handleQuickToggle(member, record)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                              status === 'paid'
                                ? 'border border-amber-300 text-amber-800 hover:bg-amber-50'
                                : 'bg-[#1E3A8A] text-white hover:bg-[#172554]'
                            }`}
                          >
                            {status === 'paid' ? 'Pending करें' : 'Paid करें'}
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditModal(member, record)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            विवरण
                          </button>
                          {status === 'paid' && record && (
                            <button
                              type="button"
                              onClick={() => handleSendWhatsAppReceipt(member, record)}
                              disabled={waLoadingId === member.id}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer whitespace-nowrap"
                            >
                              {waLoadingId === member.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <MessageCircle className="w-3.5 h-3.5" />
                              )}
                              रसीद भेजें
                            </button>
                          )}
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card List */}
          <div className="md:hidden divide-y divide-stone-100">
            {rows.map(({ member, record, status, paymentMode, paymentDate, amount }) => (
              <div key={member.id} className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-[#172554] text-base">{member.name}</h3>
                    <p className="text-xs text-stone-500">
                      {member.village} · <span className="font-mono-num">{formatINR(amount)}</span>
                    </p>
                  </div>
                  {status === 'paid' ? (
                    <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold text-xs">
                      <CheckCircle2 className="w-4 h-4" />
                      जमा
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-amber-700 font-semibold text-xs">
                      <Clock className="w-4 h-4" />
                      बाकी
                    </span>
                  )}
                </div>

                {status === 'paid' && (
                  <div className="text-xs text-stone-600 flex items-center gap-2">
                    <span>{getPaymentModeLabel(paymentMode)}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">{paymentDate || 'दिनांक दर्ज नहीं'}</span>
                  </div>
                )}

                {isAdmin && (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleQuickToggle(member, record)}
                      className={`min-h-[40px] flex-1 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                        status === 'paid'
                          ? 'border border-amber-300 text-amber-800 bg-amber-50/40'
                          : 'bg-[#1E3A8A] text-white'
                      }`}
                    >
                      {status === 'paid' ? 'Pending करें' : 'Paid करें'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(member, record)}
                      className="min-h-[40px] px-3 py-2 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
                    >
                      तारीख/माध्यम
                    </button>
                    {status === 'paid' && record && (
                      <button
                        type="button"
                        onClick={() => handleSendWhatsAppReceipt(member, record)}
                        disabled={waLoadingId === member.id}
                        className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold cursor-pointer"
                      >
                        {waLoadingId === member.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <MessageCircle className="w-3.5 h-3.5" />
                        )}
                        WhatsApp
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Admin Edit Payment Modal */}
      {editingMember && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#172554]">{editingMember.name}</h3>
                <p className="text-xs text-stone-500">
                  {formatMonthLabel(selectedMonth)} · ₹{appConfig.monthlyFeeAmount}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingMember(null)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveContribution} className="space-y-4">
              <div>
                <label className="block text-sm font-semibold text-stone-700 mb-1.5">
                  भुगतान स्थिति
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEditStatus('paid')}
                    className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                      editStatus === 'paid'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    जमा (Paid)
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditStatus('pending')}
                    className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                      editStatus === 'pending'
                        ? 'bg-amber-600 text-white border-amber-600'
                        : 'bg-white text-stone-700 border-stone-300'
                    }`}
                  >
                    बाकी (Pending)
                  </button>
                </div>
              </div>

              {editStatus === 'paid' && (
                <>
                  <div>
                    <label className="block text-sm font-semibold text-stone-700 mb-1.5">
                      भुगतान माध्यम
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setEditMode('cash')}
                        className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                          editMode === 'cash'
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                            : 'bg-white text-stone-700 border-stone-300'
                        }`}
                      >
                        नकद Cash
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditMode('online')}
                        className={`min-h-[44px] rounded-xl border text-sm font-semibold cursor-pointer ${
                          editMode === 'online'
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                            : 'bg-white text-stone-700 border-stone-300'
                        }`}
                      >
                        ऑनलाइन UPI
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-stone-700 mb-1">
                      भुगतान दिनांक (DD/MM/YYYY)
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        placeholder="DD/MM/YYYY"
                        maxLength={10}
                        className="px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                        required
                      />
                      <input
                        type="date"
                        value={ddmmyyyyToIso(editDate)}
                        onChange={(e) => setEditDate(isoToDDMMYYYY(e.target.value))}
                        className="px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-sm font-semibold text-stone-700 mb-1">
                  टिप्पणी (वैकल्पिक)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  placeholder="कोई विशेष विवरण..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
                />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingMember(null)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] cursor-pointer"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  सुरक्षित करें
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
