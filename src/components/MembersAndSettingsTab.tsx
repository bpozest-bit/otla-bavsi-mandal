import React, { useEffect, useMemo, useState } from 'react';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import {
  Edit2,
  KeyRound,
  Loader2,
  Phone,
  Plus,
  Search,
  Settings,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { AppConfig, Member, UserRole } from '../types';
import {
  ddmmyyyyToIso,
  getTodayDDMMYYYY,
  isoToDDMMYYYY,
  makeSafeId,
  normalizeMobile,
  sha256Hex,
} from '../utils/helpers';
import { ShareAppButton } from './ShareAppButton';

interface MembersAndSettingsTabProps {
  isAdmin: boolean;
  appConfig: AppConfig;
  members: Member[];
}

export const MembersAndSettingsTab: React.FC<MembersAndSettingsTabProps> = ({
  isAdmin,
  appConfig,
  members,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [mobileMap, setMobileMap] = useState<Record<string, string>>({});
  const [showMemberModal, setShowMemberModal] = useState(false);
  const [editingMemberId, setEditingMemberId] = useState<string | null>(null);
  const [savingMember, setSavingMember] = useState(false);
  const [memberError, setMemberError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [village, setVillage] = useState('नयागांव');
  const [mobile, setMobile] = useState('');
  const [oldMobileHash, setOldMobileHash] = useState('');
  const [role, setRole] = useState<UserRole>('member');
  const [isActive, setIsActive] = useState(true);
  const [joinedDate, setJoinedDate] = useState(getTodayDDMMYYYY());

  // Admin Settings State
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [upiId, setUpiId] = useState(appConfig.upiId);
  const [upiRecipient, setUpiRecipient] = useState(appConfig.upiRecipient);
  const [upiRecipientHindi, setUpiRecipientHindi] = useState(appConfig.upiRecipientHindi);
  const [monthlyFee, setMonthlyFee] = useState(String(appConfig.monthlyFeeAmount));
  const [dueDay, setDueDay] = useState(String(appConfig.dueDayOfMonth));
  const [newAdminPin, setNewAdminPin] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMsg, setSettingsMsg] = useState<string | null>(null);

  // Fetch isolated mobile numbers for Admin display in real-time when members change
  useEffect(() => {
    if (!isAdmin || members.length === 0) {
      setMobileMap({});
      return;
    }

    let cancelled = false;
    const loadContacts = async () => {
      const entries = await Promise.all(
        members.map(async (m) => {
          try {
            const snap = await getDoc(doc(db, 'members', m.id, 'private', 'contact'));
            return [m.id, snap.exists() ? String(snap.data().mobile || '') : ''] as const;
          } catch {
            return [m.id, ''] as const;
          }
        })
      );
      if (!cancelled) {
        const next: Record<string, string> = {};
        for (const [id, mob] of entries) {
          if (mob) next[id] = mob;
        }
        setMobileMap(next);
      }
    };

    void loadContacts();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, members]);

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return members;
    return members.filter((m) => {
      const mob = mobileMap[m.id] || '';
      return (
        m.name.toLowerCase().includes(q) ||
        m.village.toLowerCase().includes(q) ||
        mob.includes(q)
      );
    });
  }, [members, mobileMap, searchQuery]);

  const openAddMember = () => {
    setEditingMemberId(null);
    setName('');
    setVillage('नयागांव');
    setMobile('');
    setOldMobileHash('');
    setRole('member');
    setIsActive(true);
    setJoinedDate(getTodayDDMMYYYY());
    setMemberError(null);
    setShowMemberModal(true);
  };

  const openEditMember = async (m: Member) => {
    setEditingMemberId(m.id);
    setName(m.name);
    setVillage(m.village);
    setRole(m.role);
    setIsActive(m.isActive);
    setJoinedDate(m.joinedDate);
    setMemberError(null);

    try {
      const contactSnap = await getDoc(doc(db, 'members', m.id, 'private', 'contact'));
      if (contactSnap.exists()) {
        setMobile(String(contactSnap.data().mobile || ''));
        setOldMobileHash(String(contactSnap.data().mobileHash || ''));
      } else {
        setMobile(mobileMap[m.id] || '');
        setOldMobileHash('');
      }
    } catch {
      setMobile(mobileMap[m.id] || '');
      setOldMobileHash('');
    }
    setShowMemberModal(true);
  };

  const handleSaveMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin || !name.trim() || !village.trim()) return;
    const cleanMobile = normalizeMobile(mobile);
    if (cleanMobile.length !== 10 || !/^[0-9]{10}$/.test(cleanMobile)) {
      setMemberError('कृपया 10 अंकों का सही मोबाइल नंबर दर्ज करें।');
      return;
    }

    setSavingMember(true);
    setMemberError(null);
    const id = editingMemberId || makeSafeId('mem');
    const existing = editingMemberId ? members.find((x) => x.id === editingMemberId) : undefined;
    const mobileHash = await sha256Hex(cleanMobile);

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'members', id), {
        name: name.trim(),
        village: village.trim(),
        role,
        isActive,
        joinedDate: joinedDate.trim() || getTodayDDMMYYYY(),
        createdAt: existing?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'members', id, 'private', 'contact'), {
        mobile: cleanMobile,
        mobileHash,
        updatedAt: serverTimestamp(),
      });
      if (oldMobileHash && oldMobileHash !== mobileHash) {
        batch.delete(doc(db, 'member_lookup', oldMobileHash));
      }
      batch.set(doc(db, 'member_lookup', mobileHash), {
        memberId: id,
        name: name.trim(),
        role,
        isActive,
        updatedAt: serverTimestamp(),
      });

      await batch.commit();
      setMobileMap((prev) => ({ ...prev, [id]: cleanMobile }));
      setShowMemberModal(false);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.WRITE, `members/${id}`);
      } catch (wrapped) {
        setMemberError(
          wrapped instanceof Error ? wrapped.message : 'सदस्य सहेजने में त्रुटि हुई।'
        );
      }
    } finally {
      setSavingMember(false);
    }
  };

  const handleDeleteMember = async (m: Member) => {
    if (!isAdmin) return;
    try {
      const contactSnap = await getDoc(doc(db, 'members', m.id, 'private', 'contact')).catch(
        () => null
      );
      const hashToDelete = contactSnap?.exists()
        ? String(contactSnap.data().mobileHash || '')
        : '';
      if (hashToDelete) {
        await deleteDoc(doc(db, 'member_lookup', hashToDelete)).catch(() => undefined);
      }
      await deleteDoc(doc(db, 'members', m.id, 'private', 'contact')).catch(() => undefined);
      await deleteDoc(doc(db, 'members', m.id));
      setMobileMap((prev) => {
        const copy = { ...prev };
        delete copy[m.id];
        return copy;
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `members/${m.id}`);
    }
  };

  const openSettings = () => {
    setUpiId(appConfig.upiId);
    setUpiRecipient(appConfig.upiRecipient);
    setUpiRecipientHindi(appConfig.upiRecipientHindi);
    setMonthlyFee(String(appConfig.monthlyFeeAmount));
    setDueDay(String(appConfig.dueDayOfMonth));
    setNewAdminPin('');
    setSettingsMsg(null);
    setShowSettingsModal(true);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAdmin) return;
    setSavingSettings(true);
    setSettingsMsg(null);
    try {
      await setDoc(
        doc(db, 'settings', 'app_config'),
        {
          mandalName: appConfig.mandalName,
          upiId: upiId.trim(),
          upiRecipient: upiRecipient.trim(),
          upiRecipientHindi: upiRecipientHindi.trim(),
          monthlyFeeAmount: Math.max(1, Number(monthlyFee) || 201),
          dueDayOfMonth: Math.min(28, Math.max(1, Number(dueDay) || 10)),
          heroBannerUrl: appConfig.heroBannerUrl,
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );

      if (newAdminPin.trim()) {
        const cleanPin = newAdminPin.trim();
        if (!/^[0-9]{4,8}$/.test(cleanPin)) {
          setSettingsMsg('एडमिन पिन 4 से 8 अंकों का होना चाहिए।');
          setSavingSettings(false);
          return;
        }
        await setDoc(doc(db, 'settings', 'admin_security'), {
          adminPin: cleanPin,
          updatedAt: serverTimestamp(),
        });
      }
      setShowSettingsModal(false);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header & Search */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554] flex items-center gap-2">
              <Users className="w-5 h-5 text-[#B91C1C]" />
              पंजीकृत सदस्य सूची ({members.length})
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              केवल यहाँ पंजीकृत मोबाइल नंबर ही ऐप में लॉगिन कर सकते हैं
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <ShareAppButton variant="menu" />
            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={openSettings}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-stone-300 bg-white text-xs sm:text-sm font-semibold text-[#172554] hover:bg-stone-50 cursor-pointer whitespace-nowrap"
                >
                  <Settings className="w-4 h-4" />
                  ऐप सेटिंग्स / पिन
                </button>
                <button
                  type="button"
                  onClick={openAddMember}
                  className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-4 h-4" />
                  नया सदस्य जोड़ें
                </button>
              </>
            )}
          </div>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAdmin
                ? 'नाम, गाँव या मोबाइल नंबर से खोजें...'
                : 'सदस्य का नाम या गाँव खोजें...'
            }
            className="w-full min-h-[44px] pl-10 pr-4 py-2 rounded-xl border border-stone-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#1E3A8A]"
          />
        </div>
      </div>

      {/* Member Directory Grid */}
      {members.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          अभी कोई सदस्य नहीं जोड़ा गया है। {isAdmin ? '"नया सदस्य जोड़ें" पर क्लिक करके सदस्य जोड़ें।' : ''}
        </div>
      ) : filteredMembers.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-2xl p-10 text-center text-sm text-stone-500">
          खोज के अनुसार कोई सदस्य नहीं मिला।
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredMembers.map((m) => {
            const memberMobile = mobileMap[m.id];
            return (
              <div
                key={m.id}
                className="bg-white border border-[#D4AF37]/50 rounded-2xl p-4 shadow-sm flex items-start justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-11 h-11 rounded-full bg-[#FFFBEB] border border-[#D4AF37] flex items-center justify-center text-[#1E3A8A] font-bold shrink-0">
                    <UserCheck className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="font-bold text-[#172554] text-base truncate">{m.name}</h3>
                    <p className="text-xs text-stone-600">
                      {m.village} ·{' '}
                      <span className="font-semibold text-[#1E3A8A]">
                        {m.role === 'admin' ? 'एडमिन (Admin)' : 'सदस्य (Member)'}
                      </span>{' '}
                      ·{' '}
                      <span
                        className={
                          m.isActive ? 'text-emerald-700 font-semibold' : 'text-red-600 font-semibold'
                        }
                      >
                        {m.isActive ? 'सक्रिय' : 'निष्क्रिय'}
                      </span>
                    </p>
                    {isAdmin && (
                      <p className="text-xs text-stone-700 font-mono-num font-semibold flex items-center gap-1 pt-0.5">
                        <Phone className="w-3 h-3 text-[#B91C1C]" />
                        {memberMobile || 'लोड हो रहा है...'}
                      </p>
                    )}
                    <p className="text-[11px] text-stone-400 font-mono-num">
                      जुड़े: {m.joinedDate}
                    </p>
                  </div>
                </div>

                {isAdmin && (
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditMember(m)}
                      title="संपादित करें"
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-200 text-stone-600 hover:bg-stone-50 cursor-pointer"
                    >
                      <Edit2 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteMember(m)}
                      title="हटाएं"
                      className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-stone-200 text-stone-500 hover:text-[#B91C1C] hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Add/Edit Member Modal */}
      {showMemberModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172554]">
                {editingMemberId ? 'सदस्य संपादित करें' : 'नया सदस्य जोड़ें'}
              </h3>
              <button
                type="button"
                onClick={() => setShowMemberModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveMember} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  सदस्य का पूरा नाम *
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="जैसे: रमेश पाटीदार"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">गाँव *</label>
                  <input
                    type="text"
                    maxLength={80}
                    value={village}
                    onChange={(e) => setVillage(e.target.value)}
                    placeholder="नयागांव"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    मोबाइल नंबर (10 अंक) *
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="9826011102"
                      className="w-full pl-8 pr-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                      required
                    />
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">भूमिका</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm bg-white"
                  >
                    <option value="member">सदस्य (Member)</option>
                    <option value="admin">एडमिन (Admin)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    जुड़ने की तिथि
                  </label>
                  <input
                    type="date"
                    value={ddmmyyyyToIso(joinedDate)}
                    onChange={(e) => setJoinedDate(isoToDDMMYYYY(e.target.value))}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-sm text-stone-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isActive}
                  onChange={(e) => setIsActive(e.target.checked)}
                  className="w-4 h-4 accent-[#B91C1C]"
                />
                सक्रिय सदस्य (लॉगिन एवं मासिक सूची में शामिल)
              </label>

              {memberError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
                  {memberError}
                </div>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowMemberModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={savingMember}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#B91C1C] text-white text-sm font-semibold hover:bg-[#991B1B] cursor-pointer"
                >
                  {savingMember && <Loader2 className="w-4 h-4 animate-spin" />}
                  सुरक्षित करें
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Settings Modal */}
      {showSettingsModal && isAdmin && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/60 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#172554]">मंडल ऐप सेटिंग्स</h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveSettings} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">UPI ID</label>
                <input
                  type="text"
                  value={upiId}
                  onChange={(e) => setUpiId(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    प्राप्तकर्ता (English)
                  </label>
                  <input
                    type="text"
                    value={upiRecipient}
                    onChange={(e) => setUpiRecipient(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    प्राप्तकर्ता (हिंदी)
                  </label>
                  <input
                    type="text"
                    value={upiRecipientHindi}
                    onChange={(e) => setUpiRecipientHindi(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    मासिक शुल्क (₹)
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={monthlyFee}
                    onChange={(e) => setMonthlyFee(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-stone-700 mb-1">
                    देय तिथि (दिन)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={28}
                    value={dueDay}
                    onChange={(e) => setDueDay(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-stone-700 mb-1">
                  नया एडमिन पिन (बदलने के लिए 4-8 अंक दर्ज करें)
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    value={newAdminPin}
                    onChange={(e) => setNewAdminPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="खाली छोड़ें यदि नहीं बदलना है"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-stone-300 text-sm font-mono-num"
                  />
                </div>
              </div>

              {settingsMsg && (
                <p className="text-xs font-semibold text-[#B91C1C]">{settingsMsg}</p>
              )}

              <div className="pt-1 border-t border-stone-200 flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-stone-600">सदस्यों को लिंक भेजें:</span>
                <ShareAppButton variant="menu" />
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowSettingsModal(false)}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 text-sm font-semibold text-stone-700 cursor-pointer"
                >
                  रद्द करें
                </button>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1E3A8A] text-white text-sm font-semibold hover:bg-[#172554] cursor-pointer"
                >
                  {savingSettings && <Loader2 className="w-4 h-4 animate-spin" />}
                  सेटिंग्स सहेजें
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
