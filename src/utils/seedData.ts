import { doc, getDoc, serverTimestamp, writeBatch } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { DEFAULT_HERO_BANNER, getCurrentMonthKey, sha256Hex } from './helpers';

export async function ensureDefaultConfigs(): Promise<void> {
  try {
    const appCfgRef = doc(db, 'settings', 'app_config');
    const appCfgSnap = await getDoc(appCfgRef);
    const adminSecRef = doc(db, 'settings', 'admin_security');
    const adminSecSnap = await getDoc(adminSecRef);

    const batch = writeBatch(db);
    let hasWrites = false;

    if (!appCfgSnap.exists()) {
      batch.set(appCfgRef, {
        mandalName: 'ओटला बावसी मित्र मंडल पाटीदार, नयागांव',
        upiId: 'dhuljipatidar@ybl',
        upiRecipient: 'Dhulji Patidar',
        upiRecipientHindi: 'धूलजी पाटीदार',
        monthlyFeeAmount: 201,
        dueDayOfMonth: 10,
        heroBannerUrl: DEFAULT_HERO_BANNER,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (!adminSecSnap.exists()) {
      batch.set(adminSecRef, {
        adminPin: '2026',
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings');
  }
}

export async function seedInitialMandalData(adminUid: string): Promise<boolean> {
  const seedRef = doc(db, 'settings', 'seed_status');
  try {
    const seedSnap = await getDoc(seedRef);
    if (seedSnap.exists() && seedSnap.data().seeded === true) {
      return false;
    }

    const monthKey = getCurrentMonthKey();
    const [yyyy, mm] = monthKey.split('-');
    const sampleMembers = [
      { id: 'mem_dhulji', name: 'धूलजी पाटीदार', village: 'नयागांव', mobile: '9173207775', role: 'admin' as const },
      { id: 'mem_ramesh', name: 'रमेश पाटीदार', village: 'नयागांव', mobile: '9826011102', role: 'member' as const },
      { id: 'mem_suresh', name: 'सुरेश पाटीदार', village: 'नयागांव', mobile: '9826011103', role: 'member' as const },
      { id: 'mem_mahesh', name: 'महेश पाटीदार', village: 'नयागांव', mobile: '9826011104', role: 'member' as const },
      { id: 'mem_kailash', name: 'कैलाश पाटीदार', village: 'नयागांव', mobile: '9826011105', role: 'member' as const },
      { id: 'mem_ganesh', name: 'गणेश पाटीदार', village: 'नयागांव', mobile: '9826011106', role: 'member' as const },
    ];

    const batch = writeBatch(db);

    for (const m of sampleMembers) {
      const mobileHash = await sha256Hex(m.mobile);
      batch.set(doc(db, 'members', m.id), {
        name: m.name,
        village: m.village,
        role: m.role,
        isActive: true,
        joinedDate: `01/${mm}/${yyyy}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'members', m.id, 'private', 'contact'), {
        mobile: m.mobile,
        mobileHash,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'member_lookup', mobileHash), {
        memberId: m.id,
        name: m.name,
        role: m.role,
        isActive: true,
        updatedAt: serverTimestamp(),
      });
    }

    // Contributions for current month
    const contribPlan = [
      { m: sampleMembers[0], status: 'paid' as const, mode: 'cash' as const, date: `04/${mm}/${yyyy}` },
      { m: sampleMembers[1], status: 'paid' as const, mode: 'online' as const, date: `05/${mm}/${yyyy}` },
      { m: sampleMembers[2], status: 'paid' as const, mode: 'online' as const, date: `07/${mm}/${yyyy}` },
      { m: sampleMembers[3], status: 'paid' as const, mode: 'cash' as const, date: `08/${mm}/${yyyy}` },
      { m: sampleMembers[4], status: 'pending' as const, mode: 'none' as const, date: '' },
      { m: sampleMembers[5], status: 'pending' as const, mode: 'none' as const, date: '' },
    ];

    for (const c of contribPlan) {
      batch.set(doc(db, 'contributions', `${monthKey}_${c.m.id}`), {
        memberId: c.m.id,
        memberName: c.m.name,
        village: c.m.village,
        monthKey,
        amount: 201,
        status: c.status,
        paymentMode: c.mode,
        paymentDate: c.date,
        receiverName: 'धूलजी पाटीदार',
        updatedBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Sample Special Donations
    batch.set(doc(db, 'donations', 'don_sample_1'), {
      donationType: 'money',
      donorName: 'बद्रीलाल जी पाटीदार',
      village: 'नयागांव',
      amount: 5100,
      paymentMode: 'online',
      purpose: 'मंदिर श्रृंगार एवं आरती सहयोग',
      itemName: '',
      itemQuantity: '',
      date: `06/${mm}/${yyyy}`,
      monthKey,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'donations', 'don_sample_1', 'private', 'contact'), {
      mobile: '9826011199',
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'donations', 'don_sample_2'), {
      donationType: 'item',
      donorName: 'प्रकाश जी पाटीदार',
      village: 'नयागांव',
      amount: 0,
      paymentMode: 'item',
      purpose: 'भंडारा एवं प्रसादी हेतु',
      itemName: 'शुद्ध देसी घी एवं शक्कर',
      itemQuantity: '15 किलोग्राम घी + 50 किलोग्राम शक्कर',
      date: `08/${mm}/${yyyy}`,
      monthKey,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'donations', 'don_sample_2', 'private', 'contact'), {
      mobile: '9826011188',
      updatedAt: serverTimestamp(),
    });

    // Sample Expenses
    batch.set(doc(db, 'expenses', 'exp_sample_1'), {
      title: 'पूर्णिमा पूजा सामग्री एवं दीपक तेल',
      category: 'पूजा',
      amount: 850,
      paymentMode: 'cash',
      date: `06/${mm}/${yyyy}`,
      monthKey,
      notes: 'नियमित आरती एवं धूप-दीप सामग्री',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.set(doc(db, 'expenses', 'exp_sample_2'), {
      title: 'ओटला परिसर एलईडी लाइट फिटिंग',
      category: 'टेंट/लाइट',
      amount: 1450,
      paymentMode: 'online',
      date: `09/${mm}/${yyyy}`,
      monthKey,
      notes: 'ऑनलाइन भुगतान द्वारा',
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    // Sample Notice
    batch.set(doc(db, 'notices', 'notice_sample_1'), {
      title: 'मासिक ₹201 सहयोग एवं आगामी भजन संध्या',
      message: 'सभी मंडल सदस्यों से निवेदन है कि माह की 10 तारीख से पूर्व अपना ₹201 मासिक सहयोग धूलजी पाटीदार जी के पास जमा करवाएं। आगामी पूर्णिमा पर रात्रि 8 बजे महाआरती एवं भजन संध्या का आयोजन रहेगा।',
      eventDate: `15/${mm}/${yyyy}`,
      category: 'event',
      isPinned: true,
      createdBy: adminUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(seedRef, {
      seeded: true,
      seededAt: serverTimestamp(),
    });

    await batch.commit();
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'seedInitialMandalData');
  }
}
