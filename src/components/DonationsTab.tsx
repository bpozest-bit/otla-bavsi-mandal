import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import {
  Award,
  Camera,
  Edit2,
  Gift,
  HeartHandshake,
  IndianRupee,
  Loader2,
  MessageCircle,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AppConfig, BannerPrefill, Donation, DonationType, PaymentMode } from '../types';
import {
  buildWhatsAppUrl,
  compressImageFile,
  ddmmyyyyToIso,
  ddmmyyyyToMonthKey,
  formatINR,
  getPaymentModeLabel,
  getTodayDDMMYYYY,
  isoToDDMMYYYY,
  makeSafeId,
} from '../utils/helpers';

interface DonationsTabProps {
  isAdmin: boolean;
  adminUid: string;
  appConfig: AppConfig;
  donations: Donation[];
  onCreateThankYouBanner: (prefill: BannerPrefill) => void;
}

export const DonationsTab: React.FC<DonationsTabProps> = ({
  isAdmin,
  adminUid,
  appConfig,
  donations,
  onCreateThankYouBanner,
}) => {
  const [filterType, setFilterType] = useState<'all' | 'money' | 'item'>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [waLoadingId, setWaLoadingId] = useState<string | null>(null);

  const [donationType, setDonationType] = useState<DonationType>('money');
  const [donorName, setDonorName] = useState('');
  const [village, setVillage] = useState('नयागांव');
  const [mobile, setMobile] = useState('');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('online');
  const [purpose, setPurpose] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemQuantity, setItemQuantity] = useState('');
  const [date, setDate] = useState(getTodayDDMMYYYY());
  const [photoUrl, setPhotoUrl] = useState('');

  const filteredDonations = useMemo(() => {
    if (filterType === 'all') return donations;
    return donations.filter((d) => d.donationType === filterType);
  }, [donations, filterType]);

  const totals = useMemo(() => {
    const moneyOnly = donations.filter((d) => d.donationType === 'money');
    const totalMoney = moneyOnly.reduce((s, d) => s + (d.amount || 0), 0);
    const cashMoney = moneyOnly
      .filter((d) => d.paymentMode === 'cash')
      .reduce((s, d) => s + (d.amount || 0), 0);
    const onlineMoney = moneyOnly
      .filter((d) => d.paymentMode === 'online')
      .reduce((s, d) => s + (d.amount || 0), 0);
    const itemCount = donations.filter((d) => d.donationType === 'item').length;
    return { totalMoney, cashMoney, onlineMoney, itemCount };
  }, [donations]);

  const openAddModal = () => {
    setEditingId(null);
    setDonationType('money');
    setDonorName('');
    setVillage('नयागांव');
    setMobile('');
    setAmount('');
    setPaymentMode('online');
    setPurpose('');
    setItemName('');
    setItemQuantity('');
    setDate(getTodayDDMMYYYY());
    setPhotoUrl('');
    setShowModal(true);
  };

  const openEditModal = async (d: Donation) => {
    setEditingId(d.id);
    setDonationType(d.donationType);
    setDonorName(d.donorName);
    setVillage(d.village);
    setAmount(d.amount ? String(d.amount) : '');
    setPaymentMode(d.paymentMode === 'cash' ? 'cash' : 'online');
    setPurpose(d.purpose || '');
    setItemName(d.itemName || '');
    setItemQuantity(d.itemQuantity || '');
    setDate(d.date);
    setPhotoUrl(d.photoUrl || '');

    // Load private mobile for Admin
    try {
      const contactSnap = await getDoc(doc(db, 'donations', d.id, 'private', 'contact'));
      setMobile(contactSnap.exists() ? String(contactSnap.data().mobile || '') : '');
    } catch {
      setMobile('');
    }
    setShowModal(true);
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 600, 600, 0.78, 85000);
      setPhotoUrl(compressed);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'फ़ोटो अपलोड विफल');
    }
  };

  const handleSaveDonation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !donorName.trim() || !village.trim()) return;
    const numericAmount = donationType === 'money' ? Number(amount) : 0;
    if (donationType === 'money' && (!Number.isFinite(numericAmount) || numericAmount <= 0)) {
      return;
    }

    setSaving(true);
    const id = editingId || makeSafeId('don');
    const existing = editingId ? donations.find((x) => x.id === editingId) : undefined;
    const monthKey = ddmmyyyyToMonthKey(date);

    try {
      const batch = writeBatch(db);
      const payload: Record<string, unknown> = {
        donationType,
        donorName: donorName.trim(),
        village: village.trim(),
        amount: numericAmount,
        paymentMode: donationType === 'money' ? paymentMode : 'item',
        purpose: purpose.trim(),
        itemName: donationType === 'item' ? itemName.trim() : '',
        itemQuantity: donationType === 'item' ? itemQuantity.trim() : '',
        date: date.trim(),
        monthKey,
        createdBy: existing?.createdBy || adminUid,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (photoUrl) {
        payload.photoUrl = photoUrl;
      }

      batch.set(doc(db, 'donations', id), payload);
      batch.set(doc(db, 'donations', id, 'private', 'contact'), {
        mobile: mobile.replace(/\D/g, '').slice(0, 15),
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `donations/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteDonation = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'donations', id, 'private', 'contact')).catch(() => undefined);
      await deleteDoc(doc(db, 'donations', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `donations/${id}`);
    }
  };

  const handleWhatsAppReceipt = async (d: Donation) => {
    if (!isAdmin) return;
    setWaLoadingId(d.id);
    try {
      let donorMobile = '';
      try {
        const snap = await getDoc(doc(db, 'donations', d.id, 'private', 'contact'));
        if (snap.exists()) donorMobile = String(snap.data().mobile || '');
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `donations/${d.id}/private/contact`);
      }

      const detailLine =
        d.donationType === 'money'
          ? `राशि दान: *₹${d.amount}* (${getPaymentModeLabel(d.paymentMode)})`
          : `वस्तु दान: *${d.itemName}* (${d.itemQuantity})`;

      const msg = [
        `🙏 *ओटला बावसी मित्र मंडल पाटीदार, नयागांव* 🙏`,
        ``,
        `💐 *हार्दिक आभार एवं दान रसीद*`,
        `दानदाता: *${d.donorName}* (${d.village})`,
        detailLine,
        d.purpose ? `उद्देश्य: ${d.purpose}` : '',
        `दिनांक: *${d.date}*`,
        `प्राप्तकर्ता: *${appConfig.upiRecipientHindi}*`,
        ``,
        `आपके इस पावन सहयोग के लिए मंडल हृदय से आभारी है। 🙏`,
      ]
        .filter(Boolean)
        .join('\n');

      window.location.assign(buildWhatsAppUrl(donorMobile, msg));
    } finally {
      setWaLoadingId(null);
    }
  };

  const triggerBannerMaker = (d: Donation) => {
    onCreateThankYouBanner({
      donorName: d.donorName,
      village: d.village,
      donationType: d.donationType,
      amount: d.amount ? String(d.amount) : '',
      itemName: d.itemName || '',
      itemQuantity: d.itemQuantity || '',
      purpose: d.purpose || '',
      date: d.date,
      photoUrl: d.photoUrl,
    });
  };

  return (
    <div className="space-y-5">
      {/* Summary & Controls */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              विशेष दान एवं भेंट (Donor Wall)
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              राशि दान (नकद/ऑनलाइन) एवं वस्तु दान (घी, अनाज, लाइट, टेंट आदि) का संपूर्ण विवरण
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              नया दान दर्ज करें
            </button>
          )}
        </div>

        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
          <div className="p-3.5 rounded-xl bg-[#FDF9F0] border border-[#D4AF37]/40">
            <p className="text-xs text-stone-600">कुल राशि दान (Money Daan)</p>
            <p className="text-xl font-bold font-mono-num text-[#B91C1C] mt-0.5">
              {formatINR(totals.totalMoney)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-600">नकद बनाम ऑनलाइन</p>
            <p className="text-sm font-bold font-mono-num text-[#172554] mt-1.5">
              नकद {formatINR(totals.cashMoney)} · UPI {formatINR(totals.onlineMoney)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
            <p className="text-xs text-amber-900">कुल वस्तु दान (Vastu Daan)</p>
            <p className="text-xl font-bold font-mono-num text-amber-800 mt-0.5">
              {totals.itemCount} भेंट
            </p>
          </div>
        </div>

        {/* Filter Tabs */}
        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl w-fit">
          {(['all', 'money', 'item'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setFilterType(t)}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filterType === t
                  ? 'bg-white text-[#172554] shadow-sm'
                  : 'text-stone-600 hover:text-stone-900'
              }`}
            >
              {t === 'all' ? 'सभी भेंट' : t === 'money' ? 'राशि दान (Money)' : 'वस्तु दान (Item)'}
            </button>
          ))}
        </div>
      </div>

      {/* Donor Wall Cards */}
      {filteredDonations.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          इस श्रेणी में अभी कोई दान दर्ज नहीं है।
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredDonations.map((d) => (
            <article
              key={d.id}
              className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4"
            >
              <div className="space-y-3">
                <div className="flex items-start gap-3.5">
                  {d.photoUrl ? (
                    <img
                      src={d.photoUrl}
                      alt={d.donorName}
                      referrerPolicy="no-referrer"
                      className="w-16 h-16 rounded-full object-cover border-2 border-[#D4AF37] shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-full bg-[#FDF9F0] border-2 border-[#D4AF37] flex items-center justify-center text-[#B91C1C] shrink-0">
                      {d.donationType === 'money' ? (
                        <HeartHandshake className="w-7 h-7" />
                      ) : (
                        <Gift className="w-7 h-7" />
                      )}
                    </div>
                  )}

                  <div className="min-w-0 flex-1">
                    <h3 className="text-base font-bold text-[#172554] truncate">
                      {d.donorName}
                    </h3>
                    <p className="text-xs text-stone-500">
                      {d.village} · <span className="font-mono-num">{d.date}</span>
                    </p>
                    <div className="mt-1.5">
                      {d.donationType === 'money' ? (
                        <p className="text-lg font-extrabold font-mono-num text-[#B91C1C]">
                          {formatINR(d.amount)}
                          <span className="ml-2 text-xs font-medium text-stone-600">
                            ({getPaymentModeLabel(d.paymentMode)})
                          </span>
                        </p>
                      ) : (
                        <p className="text-sm font-bold text-[#1E3A8A]">
                          वस्तु: {d.itemName} · {d.itemQuantity}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {d.purpose && (
                  <p className="text-xs sm:text-sm text-stone-600 bg-[#FDF9F0] rounded-xl px-3 py-2 border border-[#D4AF37]/30">
                    उद्देश्य: {d.purpose}
                  </p>
                )}
              </div>

              <div className="pt-3 border-t border-stone-100 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => triggerBannerMaker(d)}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Award className="w-3.5 h-3.5 text-[#FACC15]" />
                  आभार बैनर बनाएं
                </button>

                {isAdmin && (
                  <>
                    <button
                      type="button"
                      onClick={() => handleWhatsAppReceipt(d)}
                      disabled={waLoadingId === d.id}
                      className="min-h-[40px] inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] cursor-pointer whitespace-nowrap"
                    >
                      {waLoadingId === d.id ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <MessageCircle className="w-3.5 h-3.5" />
                      )}
                      रसीद
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(d)}
                      title="संपादित करें"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteDonation(d.id)}
                      title="हटाएं"
                      className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-xl border border-stone-200 text-stone-500 hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Add/Edit Donation Modal (Admin) */}
      {showModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172554]">
                {editingId ? 'दान विवरण संपादित करें' : 'नया विशेष दान दर्ज करें'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveDonation} className="space-y-4">
              {/* Type Toggle */}
              <div className="grid grid-cols-2 gap-2 p-1 bg-stone-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setDonationType('money')}
                  className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                    donationType === 'money'
                      ? 'bg-[#B91C1C] text-white shadow-sm'
                      : 'text-stone-700'
                  }`}
                >
                  <IndianRupee className="w-4 h-4" />
                  राशि दान (Money)
                </button>
                <button
                  type="button"
                  onClick={() => setDonationType('item')}
                  className={`min-h-[42px] flex items-center justify-center gap-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                    donationType === 'item'
                      ? 'bg-[#1E3A8A] text-white shadow-sm'
                      : 'text-stone-700'
                  }`}
                >
                  <Gift className="w-4 h-4" />
                  वस्तु दान (Item)
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    दानदाता का नाम *
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={donorName}
                    onChange={(e) => setDonorName(e.target.value)}
                    placeholder="श्री बद्रीलाल जी पाटीदार"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    गाँव / पता *
                  </label>
                  <input
                    type="text"
                    maxLength={100}
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="नयागांव"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    मोबाइल नंबर (रसीद हेतु)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    value={mobile}
                    onChange={(e) => setMobile(e.target.value.replace(/\D/g, ''))}
                    placeholder="10 अंकों का नंबर"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    दिनांक (DD/MM/YYYY) *
                  </label>
                  <input
                    type="date"
                    value={ddmmyyyyToIso(date)}
                    onChange={(e) => setDate(isoToDDMMYYYY(e.target.value))}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                    required
                  />
                </div>
              </div>

              {donationType === 'money' ? (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      दान राशि (₹) *
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={10000000}
                      value={amount}
                      onChange={(e) => setAmount(e.target.value)}
                      placeholder="5100"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      भुगतान माध्यम
                    </label>
                    <select
                      value={paymentMode}
                      onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
                    >
                      <option value="online">ऑनलाइन UPI</option>
                      <option value="cash">नकद Cash</option>
                    </select>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      वस्तु का नाम *
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={itemName}
                      onChange={(e) => setItemName(e.target.value)}
                      placeholder="जैसे: शुद्ध घी, अनाज, लाइट, टेंट"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-stone-700 mb-1">
                      मात्रा / विवरण *
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={itemQuantity}
                      onChange={(e) => setItemQuantity(e.target.value)}
                      placeholder="जैसे: 15 किलो, 2 सेट"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                      required
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  उद्देश्य / विशेष टिप्पणी
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="जैसे: मंदिर निर्माण, भंडारा, आरती सहयोग"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  दानदाता की फ़ोटो (वैकल्पिक)
                </label>
                <div className="flex items-center gap-3">
                  {photoUrl && (
                    <img
                      src={photoUrl}
                      alt="Donor Preview"
                      className="w-12 h-12 rounded-full object-cover border border-[#D4AF37]"
                    />
                  )}
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer">
                    <Camera className="w-4 h-4" />
                    {photoUrl ? 'फ़ोटो बदलें' : 'फ़ोटो चुनें'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                  </label>
                  {photoUrl && (
                    <button
                      type="button"
                      onClick={() => setPhotoUrl('')}
                      className="text-xs text-[#B91C1C] font-semibold cursor-pointer"
                    >
                      हटाएं
                    </button>
                  )}
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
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
                  {editingId ? 'अपडेट करें' : 'सहेजें'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
