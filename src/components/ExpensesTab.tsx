import React, { useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import {
  Camera,
  Edit2,
  Eye,
  Loader2,
  Plus,
  Receipt,
  Trash2,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { Expense, ExpenseCategory, PaymentMode } from '../types';
import {
  compressImageFile,
  ddmmyyyyToIso,
  ddmmyyyyToMonthKey,
  EXPENSE_CATEGORIES,
  formatINR,
  formatMonthLabel,
  getPaymentModeLabel,
  getRecentMonthKeys,
  getTodayDDMMYYYY,
  isoToDDMMYYYY,
  makeSafeId,
} from '../utils/helpers';

interface ExpensesTabProps {
  isAdmin: boolean;
  adminUid: string;
  expenses: Expense[];
}

export const ExpensesTab: React.FC<ExpensesTabProps> = ({
  isAdmin,
  adminUid,
  expenses,
}) => {
  const [selectedMonth, setSelectedMonth] = useState<string>('all');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [showModal, setShowModal] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [billPreviewUrl, setBillPreviewUrl] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ExpenseCategory>('पूजा');
  const [amount, setAmount] = useState('');
  const [paymentMode, setPaymentMode] = useState<PaymentMode>('cash');
  const [date, setDate] = useState(getTodayDDMMYYYY());
  const [notes, setNotes] = useState('');
  const [billPhotoUrl, setBillPhotoUrl] = useState('');

  const monthOptions = useMemo(() => getRecentMonthKeys(18), []);

  const filteredExpenses = useMemo(() => {
    return expenses.filter((e) => {
      if (selectedMonth !== 'all' && e.monthKey !== selectedMonth) return false;
      if (selectedCategory !== 'all' && e.category !== selectedCategory) return false;
      return true;
    });
  }, [expenses, selectedMonth, selectedCategory]);

  const summary = useMemo(() => {
    const total = filteredExpenses.reduce((s, e) => s + (e.amount || 0), 0);
    const cash = filteredExpenses
      .filter((e) => e.paymentMode === 'cash')
      .reduce((s, e) => s + (e.amount || 0), 0);
    const online = filteredExpenses
      .filter((e) => e.paymentMode === 'online')
      .reduce((s, e) => s + (e.amount || 0), 0);
    return { total, cash, online };
  }, [filteredExpenses]);

  const openAddModal = () => {
    setEditingId(null);
    setTitle('');
    setCategory('पूजा');
    setAmount('');
    setPaymentMode('cash');
    setDate(getTodayDDMMYYYY());
    setNotes('');
    setBillPhotoUrl('');
    setShowModal(true);
  };

  const openEditModal = (e: Expense) => {
    setEditingId(e.id);
    setTitle(e.title);
    setCategory(e.category);
    setAmount(String(e.amount));
    setPaymentMode(e.paymentMode);
    setDate(e.date);
    setNotes(e.notes || '');
    setBillPhotoUrl(e.billPhotoUrl || '');
    setShowModal(true);
  };

  const handleBillUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressImageFile(file, 900, 900, 0.78, 95000);
      setBillPhotoUrl(compressed);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'बिल फ़ोटो अपलोड विफल');
    }
  };

  const handleSaveExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !title.trim()) return;
    const numericAmount = Number(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return;

    setSaving(true);
    const id = editingId || makeSafeId('exp');
    const existing = editingId ? expenses.find((x) => x.id === editingId) : undefined;
    const monthKey = ddmmyyyyToMonthKey(date);

    try {
      const payload: Record<string, unknown> = {
        title: title.trim(),
        category,
        amount: numericAmount,
        paymentMode,
        date: date.trim(),
        monthKey,
        notes: notes.trim(),
        createdBy: existing?.createdBy || adminUid,
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (billPhotoUrl) {
        payload.billPhotoUrl = billPhotoUrl;
      }

      await setDoc(doc(db, 'expenses', id), payload);
      setShowModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `expenses/${id}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteExpense = async (id: string) => {
    if (!isAdmin) return;
    try {
      await deleteDoc(doc(db, 'expenses', id));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `expenses/${id}`);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              खर्च विवरण (Hisab / Expenses)
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              पूजा, भंडारा, टेंट/लाइट, निर्माण एवं अन्य मंडल खर्चों का पारदर्शी हिसाब
            </p>
          </div>
          {isAdmin && (
            <button
              type="button"
              onClick={openAddModal}
              className="min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              नया खर्च जोड़ें
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-stone-100">
          <div className="p-3.5 rounded-xl bg-[#FDF9F0] border border-[#D4AF37]/40">
            <p className="text-xs text-stone-600">चयनित कुल खर्च</p>
            <p className="text-xl font-bold font-mono-num text-[#B91C1C] mt-0.5">
              {formatINR(summary.total)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-600">नकद खर्च (Cash)</p>
            <p className="text-xl font-bold font-mono-num text-[#172554] mt-0.5">
              {formatINR(summary.cash)}
            </p>
          </div>
          <div className="p-3.5 rounded-xl bg-stone-50 border border-stone-200">
            <p className="text-xs text-stone-600">ऑनलाइन खर्च (UPI)</p>
            <p className="text-xl font-bold font-mono-num text-[#172554] mt-0.5">
              {formatINR(summary.online)}
            </p>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row gap-3 pt-1">
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            aria-label="माह फ़िल्टर"
            className="min-h-[44px] px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-sm font-semibold text-[#172554]"
          >
            <option value="all">सभी माह</option>
            {monthOptions.map((mk) => (
              <option key={mk} value={mk}>
                {formatMonthLabel(mk)}
              </option>
            ))}
          </select>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-xl">
            <button
              type="button"
              onClick={() => setSelectedCategory('all')}
              className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                selectedCategory === 'all'
                  ? 'bg-white text-[#172554] shadow-sm'
                  : 'text-stone-600'
              }`}
            >
              सभी श्रेणी
            </button>
            {EXPENSE_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(cat)}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  selectedCategory === cat
                    ? 'bg-white text-[#172554] shadow-sm'
                    : 'text-stone-600'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Expense List */}
      {filteredExpenses.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          चयनित फ़िल्टर के लिए कोई खर्च दर्ज नहीं है।
        </div>
      ) : (
        <div className="bg-white border border-[#D4AF37]/50 rounded-2xl overflow-hidden shadow-sm">
          {/* Desktop Table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-[#FDF9F0] border-b border-stone-200 text-xs font-semibold text-stone-600">
                  <th className="py-3.5 px-4">खर्च विवरण</th>
                  <th className="py-3.5 px-4">श्रेणी</th>
                  <th className="py-3.5 px-4">माध्यम</th>
                  <th className="py-3.5 px-4">दिनांक</th>
                  <th className="py-3.5 px-4 text-right">राशि</th>
                  <th className="py-3.5 px-4 text-right">बिल / कार्य</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100 text-sm">
                {filteredExpenses.map((exp) => (
                  <tr key={exp.id} className="hover:bg-stone-50/70">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-[#172554]">{exp.title}</div>
                      {exp.notes && <div className="text-xs text-stone-500 mt-0.5">{exp.notes}</div>}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-semibold text-[#B91C1C]">
                      {exp.category}
                    </td>
                    <td className="py-3.5 px-4 text-xs text-stone-700">
                      {getPaymentModeLabel(exp.paymentMode)}
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono-num text-stone-700">
                      {exp.date}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-num font-bold text-[#B91C1C]">
                      {formatINR(exp.amount)}
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="flex items-center justify-end gap-2">
                        {exp.billPhotoUrl && (
                          <button
                            type="button"
                            onClick={() => setBillPreviewUrl(exp.billPhotoUrl!)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 text-xs font-semibold text-[#1E3A8A] hover:bg-stone-50 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            बिल देखें
                          </button>
                        )}
                        {isAdmin && (
                          <>
                            <button
                              type="button"
                              onClick={() => openEditModal(exp)}
                              title="संपादित करें"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                            >
                              <Edit2 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteExpense(exp.id)}
                              title="हटाएं"
                              className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-200 text-stone-500 hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards */}
          <div className="md:hidden divide-y divide-stone-100">
            {filteredExpenses.map((exp) => (
              <div key={exp.id} className="p-4 space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-[#172554] text-sm">{exp.title}</h3>
                    <p className="text-xs text-stone-500 mt-0.5">
                      {exp.category} · {getPaymentModeLabel(exp.paymentMode)} ·{' '}
                      <span className="font-mono-num">{exp.date}</span>
                    </p>
                  </div>
                  <span className="font-mono-num font-bold text-[#B91C1C] text-base shrink-0">
                    {formatINR(exp.amount)}
                  </span>
                </div>
                {exp.notes && <p className="text-xs text-stone-600">{exp.notes}</p>}
                <div className="flex items-center gap-2 pt-1">
                  {exp.billPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setBillPreviewUrl(exp.billPhotoUrl!)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold text-[#1E3A8A] cursor-pointer"
                    >
                      <Receipt className="w-3.5 h-3.5" />
                      बिल फ़ोटो देखें
                    </button>
                  )}
                  {isAdmin && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(exp)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-stone-300 text-xs font-semibold text-stone-700 cursor-pointer"
                      >
                        संपादित
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteExpense(exp.id)}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl border border-red-200 text-xs font-semibold text-[#B91C1C] cursor-pointer"
                      >
                        हटाएं
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add/Edit Modal */}
      {showModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4 my-8">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172554]">
                {editingId ? 'खर्च संपादित करें' : 'नया खर्च जोड़ें'}
              </h3>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveExpense} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  खर्च का विवरण / शीर्षक *
                </label>
                <input
                  type="text"
                  maxLength={140}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="जैसे: पूर्णिमा भंडारा सब्जी व किराना"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">श्रेणी *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as ExpenseCategory)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    {EXPENSE_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    राशि (₹) *
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={10000000}
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="1200"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    भुगतान माध्यम
                  </label>
                  <select
                    value={paymentMode}
                    onChange={(e) => setPaymentMode(e.target.value as PaymentMode)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="cash">नकद Cash</option>
                    <option value="online">ऑनलाइन UPI</option>
                  </select>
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

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  टिप्पणी (वैकल्पिक)
                </label>
                <input
                  type="text"
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="दुकानदार का नाम या अन्य विवरण..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1.5">
                  बिल की फ़ोटो (वैकल्पिक)
                </label>
                <div className="flex items-center gap-3">
                  {billPhotoUrl && (
                    <img
                      src={billPhotoUrl}
                      alt="Bill Preview"
                      className="w-12 h-12 rounded-lg object-cover border border-stone-300"
                    />
                  )}
                  <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-stone-300 bg-stone-50 text-xs font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer">
                    <Camera className="w-4 h-4" />
                    {billPhotoUrl ? 'बिल बदलें' : 'बिल अपलोड करें'}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleBillUpload}
                      className="hidden"
                    />
                  </label>
                  {billPhotoUrl && (
                    <button
                      type="button"
                      onClick={() => setBillPhotoUrl('')}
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

      {/* Bill Photo Lightbox */}
      {billPreviewUrl && (
        <div
          onClick={() => setBillPreviewUrl(null)}
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl max-w-2xl w-full p-3 space-y-2"
          >
            <div className="flex items-center justify-between px-2 pt-1">
              <span className="text-sm font-bold text-[#172554]">बिल फ़ोटो</span>
              <button
                type="button"
                onClick={() => setBillPreviewUrl(null)}
                className="p-1.5 rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={billPreviewUrl}
              alt="Expense Bill"
              className="w-full max-h-[75vh] object-contain rounded-xl"
            />
          </div>
        </div>
      )}
    </div>
  );
};
