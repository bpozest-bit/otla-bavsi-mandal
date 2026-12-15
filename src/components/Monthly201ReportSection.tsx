import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileDown,
  FileSpreadsheet,
  Loader2,
  Mail,
  MessageCircle,
  Plus,
  Send,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  AppConfig,
  Contribution,
  Member,
  ReportAutomationSettings,
} from '../types';
import {
  buildWhatsAppUrl,
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  getPaymentModeLabel,
  getPreviousMonthKey,
  HINDI_MONTHS,
  normalizeMobile,
} from '../utils/helpers';

interface Monthly201ReportSectionProps {
  isAdmin: boolean;
  appConfig: AppConfig;
  members: Member[];
  contributions: Contribution[];
  openSendModalSignal?: number;
}

interface ReportRow {
  memberId: string;
  memberName: string;
  unit: string;
  amount: number;
  paymentDate: string;
  paymentMode: string;
  status: 'Paid' | 'Unpaid';
}

const DEFAULT_AUTOMATION: ReportAutomationSettings = {
  autoSendEnabled: false,
  deliveryChannel: 'whatsapp',
  whatsappRecipients: [],
  emailRecipients: [],
  lastAutoSentMonthKey: '',
};

const AUTOMATION_CACHE_KEY = 'obmm_report_automation_v1';

export const Monthly201ReportSection: React.FC<Monthly201ReportSectionProps> = ({
  isAdmin,
  appConfig,
  members,
  contributions,
  openSendModalSignal = 0,
}) => {
  const currentKey = getCurrentMonthKey();
  const [selectedYear, setSelectedYear] = useState(currentKey.slice(0, 4));
  const [selectedMonthNum, setSelectedMonthNum] = useState(currentKey.slice(5, 7));
  const selectedMonthKey = `${selectedYear}-${selectedMonthNum}`;

  const [queriedContribs, setQueriedContribs] = useState<Contribution[] | null>(null);
  const [queryLoading, setQueryLoading] = useState(false);

  const [exportingPdf, setExportingPdf] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [showSendModal, setShowSendModal] = useState(false);
  const [copiedReportText, setCopiedReportText] = useState(false);

  // Automation & Recipient List State
  const [automation, setAutomation] = useState<ReportAutomationSettings>(() => {
    try {
      const raw = window.localStorage.getItem(AUTOMATION_CACHE_KEY);
      if (raw) {
        return { ...DEFAULT_AUTOMATION, ...(JSON.parse(raw) as Partial<ReportAutomationSettings>) };
      }
    } catch {
      // Ignore cache error
    }
    return DEFAULT_AUTOMATION;
  });
  const [waInput, setWaInput] = useState('');
  const [emailInput, setEmailInput] = useState('');
  const [recipientError, setRecipientError] = useState<string | null>(null);
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [automationFeedback, setAutomationFeedback] = useState<string | null>(null);

  const report201Ref = useRef<HTMLDivElement>(null);

  // Open send modal when parent triggers "Send Monthly 201 Report"
  useEffect(() => {
    if (openSendModalSignal > 0) {
      setShowSendModal(true);
    }
  }, [openSendModalSignal]);

  // Load automation settings from Firestore
  useEffect(() => {
    let active = true;
    const loadAutomation = async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'report_automation'));
        if (active && snap.exists()) {
          const data = snap.data() as Partial<ReportAutomationSettings>;
          const merged: ReportAutomationSettings = {
            autoSendEnabled: Boolean(data.autoSendEnabled),
            deliveryChannel:
              data.deliveryChannel === 'email' || data.deliveryChannel === 'both'
                ? data.deliveryChannel
                : 'whatsapp',
            whatsappRecipients: Array.isArray(data.whatsappRecipients)
              ? data.whatsappRecipients.map(String)
              : [],
            emailRecipients: Array.isArray(data.emailRecipients)
              ? data.emailRecipients.map(String)
              : [],
            lastAutoSentMonthKey: String(data.lastAutoSentMonthKey || ''),
          };
          setAutomation(merged);
          try {
            window.localStorage.setItem(AUTOMATION_CACHE_KEY, JSON.stringify(merged));
          } catch {
            // Ignore
          }
        }
      } catch {
        // Use cached settings when offline
      }
    };
    void loadAutomation();
    return () => {
      active = false;
    };
  }, []);

  // Query contributions specifically for the selected month from Firestore
  useEffect(() => {
    let active = true;
    const fetchMonthContribs = async () => {
      setQueryLoading(true);
      try {
        const q = query(
          collection(db, 'contributions'),
          where('monthKey', '==', selectedMonthKey),
          limit(500)
        );
        const snap = await getDocs(q);
        if (active) {
          setQueriedContribs(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<Contribution, 'id'>),
            }))
          );
        }
      } catch {
        if (active) {
          setQueriedContribs(null);
        }
      } finally {
        if (active) {
          setQueryLoading(false);
        }
      }
    };
    void fetchMonthContribs();
    return () => {
      active = false;
    };
  }, [selectedMonthKey, contributions]);

  const yearOptions = useMemo(() => {
    const years = new Set<string>();
    const nowYear = new Date().getFullYear();
    for (let y = nowYear - 2; y <= nowYear + 1; y++) {
      years.add(String(y));
    }
    contributions.forEach((c) => {
      if (c.monthKey?.length >= 4) years.add(c.monthKey.slice(0, 4));
    });
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [contributions]);

  const { paidRows, unpaidRows, summary } = useMemo(() => {
    const monthRecords =
      queriedContribs !== null
        ? queriedContribs
        : contributions.filter((c) => c.monthKey === selectedMonthKey);

    const recordMap = new Map<string, Contribution>();
    monthRecords.forEach((c) => recordMap.set(c.memberId, c));

    const memberIdsSeen = new Set<string>();
    const combinedMembers: { id: string; name: string; village: string; isActive: boolean }[] = [];

    members.forEach((m) => {
      if (m.isActive || recordMap.has(m.id)) {
        memberIdsSeen.add(m.id);
        combinedMembers.push({
          id: m.id,
          name: m.name,
          village: m.village,
          isActive: m.isActive,
        });
      }
    });

    // Include any historical contribution rows whose member doc was removed
    monthRecords.forEach((rec) => {
      if (!memberIdsSeen.has(rec.memberId)) {
        memberIdsSeen.add(rec.memberId);
        combinedMembers.push({
          id: rec.memberId,
          name: rec.memberName,
          village: rec.village,
          isActive: true,
        });
      }
    });

    combinedMembers.sort((a, b) => a.name.localeCompare(b.name, 'hi'));

    const paid: ReportRow[] = [];
    const unpaid: ReportRow[] = [];

    combinedMembers.forEach((m) => {
      const rec = recordMap.get(m.id);
      if (rec && rec.status === 'paid') {
        paid.push({
          memberId: m.id,
          memberName: rec.memberName || m.name,
          unit: rec.village || m.village,
          amount: rec.amount || appConfig.monthlyFeeAmount,
          paymentDate: rec.paymentDate || '—',
          paymentMode: getPaymentModeLabel(rec.paymentMode),
          status: 'Paid',
        });
      } else {
        unpaid.push({
          memberId: m.id,
          memberName: m.name,
          unit: m.village,
          amount: rec?.amount || appConfig.monthlyFeeAmount,
          paymentDate: '—',
          paymentMode: 'बाकी',
          status: 'Unpaid',
        });
      }
    });

    const totalCollected = paid.reduce((sum, r) => sum + r.amount, 0);
    const totalPending = unpaid.reduce((sum, r) => sum + r.amount, 0);

    return {
      paidRows: paid,
      unpaidRows: unpaid,
      summary: {
        totalMembers: combinedMembers.length,
        paidCount: paid.length,
        totalCollected,
        unpaidCount: unpaid.length,
        totalPending,
      },
    };
  }, [queriedContribs, contributions, members, selectedMonthKey, appConfig.monthlyFeeAmount]);

  const monthTitle = formatMonthLabel(selectedMonthKey);

  const reportMessageText = useMemo(() => {
    const paidLines =
      paidRows.length > 0
        ? paidRows
            .map(
              (r, idx) =>
                `${idx + 1}. ${r.memberName} (${r.unit}) — ₹${r.amount} (${r.paymentDate})`
            )
            .join('\n')
        : 'कोई भुगतान दर्ज नहीं।';

    const unpaidLines =
      unpaidRows.length > 0
        ? unpaidRows
            .map((r, idx) => `${idx + 1}. ${r.memberName} (${r.unit}) — ₹${r.amount} बाकी`)
            .join('\n')
        : 'सभी सदस्यों का योगदान जमा है!';

    return [
      `🙏 *${appConfig.mandalName}* 🙏`,
      `📊 *मासिक ₹${appConfig.monthlyFeeAmount} योगदान रिपोर्ट — ${monthTitle}*`,
      ``,
      `👥 *कुल सदस्य:* ${summary.totalMembers}`,
      `✅ *जमा (Paid):* ${summary.paidCount} सदस्य — *${formatINR(summary.totalCollected)}*`,
      `⏳ *बाकी (Unpaid):* ${summary.unpaidCount} सदस्य — *${formatINR(summary.totalPending)}*`,
      ``,
      `✅ *जमा सदस्य सूची (${summary.paidCount}):*`,
      paidLines,
      ``,
      `⏳ *बाकी सदस्य सूची (${summary.unpaidCount}):*`,
      unpaidLines,
      ``,
      `UPI भुगतान: ${appConfig.upiId} (${appConfig.upiRecipientHindi})`,
    ].join('\n');
  }, [appConfig, monthTitle, summary, paidRows, unpaidRows]);

  const handleDownloadPdf = async () => {
    if (!report201Ref.current) return;
    setExportingPdf(true);
    setExportError(null);
    try {
      const dataUrl = await toPng(report201Ref.current, {
        pixelRatio: 2,
        backgroundColor: '#FFFFFF',
      });
      const img = new Image();
      img.src = dataUrl;
      await new Promise((res) => {
        img.onload = res;
      });
      const pdf = new jsPDF('p', 'mm', 'a4');
      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const margin = 8;
      const usableW = pageWidth - margin * 2;
      const imgHeightMm = (img.height * usableW) / img.width;

      let heightLeft = imgHeightMm;
      let position = margin;
      pdf.addImage(dataUrl, 'PNG', margin, position, usableW, imgHeightMm);
      heightLeft -= pageHeight - margin * 2;

      while (heightLeft > 0) {
        position = heightLeft - imgHeightMm + margin;
        pdf.addPage();
        pdf.addImage(dataUrl, 'PNG', margin, position, usableW, imgHeightMm);
        heightLeft -= pageHeight - margin * 2;
      }

      pdf.save(`Otla_Bavsi_201_Report_${selectedMonthKey}.pdf`);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'PDF डाउनलोड करने में समस्या हुई।');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleDownloadCsv = () => {
    const escapeCsv = (val: string | number) => {
      const str = String(val ?? '');
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines: string[] = [
      ['Otla Bavsi Mitra Mandal - Monthly 201 Contribution Report', monthTitle].map(escapeCsv).join(','),
      ['Total Members', summary.totalMembers, 'Paid Count', summary.paidCount, 'Amount Collected (INR)', summary.totalCollected, 'Unpaid Count', summary.unpaidCount, 'Pending Amount (INR)', summary.totalPending].map(escapeCsv).join(','),
      '',
      ['Status', 'Member Name', 'Member ID', 'Unit / Village', 'Amount (INR)', 'Payment Mode', 'Payment Date'].map(escapeCsv).join(','),
    ];

    [...paidRows, ...unpaidRows].forEach((r) => {
      lines.push(
        [
          r.status,
          r.memberName,
          r.memberId,
          r.unit,
          r.amount,
          r.paymentMode,
          r.paymentDate,
        ]
          .map(escapeCsv)
          .join(',')
      );
    });

    const csvContent = '\uFEFF' + lines.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Otla_Bavsi_201_Report_${selectedMonthKey}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const saveAutomationConfig = async (nextConfig: ReportAutomationSettings, feedbackMsg?: string) => {
    setAutomation(nextConfig);
    try {
      window.localStorage.setItem(AUTOMATION_CACHE_KEY, JSON.stringify(nextConfig));
    } catch {
      // Ignore
    }
    if (!isAdmin) return;
    setSavingAutomation(true);
    setAutomationFeedback(null);
    try {
      await setDoc(
        doc(db, 'settings', 'report_automation'),
        {
          autoSendEnabled: nextConfig.autoSendEnabled,
          deliveryChannel: nextConfig.deliveryChannel,
          whatsappRecipients: nextConfig.whatsappRecipients.slice(0, 20),
          emailRecipients: nextConfig.emailRecipients.slice(0, 20),
          lastAutoSentMonthKey: nextConfig.lastAutoSentMonthKey || '',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      if (feedbackMsg) {
        setAutomationFeedback(feedbackMsg);
        setTimeout(() => setAutomationFeedback(null), 3000);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'settings/report_automation');
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleAddWaRecipient = () => {
    const cleaned = normalizeMobile(waInput);
    if (cleaned.length !== 10 || !/^[0-9]{10}$/.test(cleaned)) {
      setRecipientError('कृपया 10 अंकों का सही WhatsApp मोबाइल नंबर दर्ज करें।');
      return;
    }
    if (automation.whatsappRecipients.includes(cleaned)) {
      setRecipientError('यह मोबाइल नंबर सूची में पहले से मौजूद है।');
      return;
    }
    if (automation.whatsappRecipients.length >= 20) {
      setRecipientError('अधिकतम 20 WhatsApp प्राप्तकर्ता जोड़े जा सकते हैं।');
      return;
    }
    setRecipientError(null);
    setWaInput('');
    void saveAutomationConfig(
      {
        ...automation,
        whatsappRecipients: [...automation.whatsappRecipients, cleaned],
      },
      'WhatsApp प्राप्तकर्ता सहेजा गया!'
    );
  };

  const handleRemoveWaRecipient = (mob: string) => {
    void saveAutomationConfig({
      ...automation,
      whatsappRecipients: automation.whatsappRecipients.filter((x) => x !== mob),
    });
  };

  const handleAddEmailRecipient = () => {
    const cleaned = emailInput.trim().toLowerCase();
    if (!cleaned || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleaned)) {
      setRecipientError('कृपया सही ईमेल पता (Email Address) दर्ज करें।');
      return;
    }
    if (automation.emailRecipients.includes(cleaned)) {
      setRecipientError('यह ईमेल पता सूची में पहले से मौजूद है।');
      return;
    }
    if (automation.emailRecipients.length >= 20) {
      setRecipientError('अधिकतम 20 ईमेल प्राप्तकर्ता जोड़े जा सकते हैं।');
      return;
    }
    setRecipientError(null);
    setEmailInput('');
    void saveAutomationConfig(
      {
        ...automation,
        emailRecipients: [...automation.emailRecipients, cleaned],
      },
      'ईमेल प्राप्तकर्ता सहेजा गया!'
    );
  };

  const handleRemoveEmailRecipient = (email: string) => {
    void saveAutomationConfig({
      ...automation,
      emailRecipients: automation.emailRecipients.filter((x) => x !== email),
    });
  };

  const handleToggleAutomation = () => {
    const nextEnabled = !automation.autoSendEnabled;
    void saveAutomationConfig(
      {
        ...automation,
        autoSendEnabled: nextEnabled,
      },
      nextEnabled
        ? 'मासिक ऑटो-सेंड (1 तारीख) चालू कर दिया गया है।'
        : 'मासिक ऑटो-सेंड बंद कर दिया गया है।'
    );
  };

  const handleCopyReportText = async () => {
    try {
      await navigator.clipboard.writeText(reportMessageText);
      setCopiedReportText(true);
      setTimeout(() => setCopiedReportText(false), 2500);
    } catch {
      // Ignore
    }
  };

  const mailtoRecipients = automation.emailRecipients.join(',');
  const emailSubject = encodeURIComponent(
    `Monthly Rs. ${appConfig.monthlyFeeAmount} Contribution Report - ${monthTitle} (${appConfig.mandalName})`
  );
  const emailBody = encodeURIComponent(reportMessageText.replace(/\*/g, ''));
  const mailtoHref = `mailto:${mailtoRecipients}?subject=${emailSubject}&body=${emailBody}`;

  const prevMonthKey = getPreviousMonthKey();
  const isFirstOfMonthDue =
    isAdmin &&
    automation.autoSendEnabled &&
    new Date().getDate() === 1 &&
    automation.lastAutoSentMonthKey !== prevMonthKey;

  const nextScheduleDate = useMemo(() => {
    const now = new Date();
    const nextFirst = new Date(now.getFullYear(), now.getMonth() + 1, 1);
    const dd = String(nextFirst.getDate()).padStart(2, '0');
    const monthName = HINDI_MONTHS[nextFirst.getMonth()];
    return `${dd} ${monthName} ${nextFirst.getFullYear()}`;
  }, []);

  return (
    <div className="space-y-5">
      {/* 1st-of-Month Auto-Send Alert Banner */}
      {isFirstOfMonthDue && (
        <div className="bg-amber-50 border-2 border-[#D4AF37] rounded-2xl p-4 sm:p-5 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <p className="text-sm sm:text-base font-bold text-[#B91C1C] flex items-center gap-2">
              <CalendarClock className="w-5 h-5" />
              माह की 1 तारीख: पिछले माह ({formatMonthLabel(prevMonthKey)}) की ₹{appConfig.monthlyFeeAmount} रिपोर्ट भेजने के लिए तैयार है!
            </p>
            <p className="text-xs text-stone-600">
              आपका ऑटो-सेंड चालू है। नीचे क्लिक करके पिछले माह का विवरण खोलें और प्राप्तकर्ताओं को भेजें।
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedYear(prevMonthKey.slice(0, 4));
              setSelectedMonthNum(prevMonthKey.slice(5, 7));
              setShowSendModal(true);
              void saveAutomationConfig({
                ...automation,
                lastAutoSentMonthKey: prevMonthKey,
              });
            }}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Send className="w-4 h-4 text-[#FACC15]" />
            पिछले माह की रिपोर्ट भेजें
          </button>
        </div>
      )}

      {/* Filter, Export & Send Controls Card */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-[#172554]">
              Monthly ₹{appConfig.monthlyFeeAmount} Contribution Report
            </h3>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              चयनित माह के जमा (Paid) व बाकी (Unpaid) सदस्यों की संपूर्ण सूची, PDF/CSV डाउनलोड और WhatsApp/Email प्रेषण
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={exportingPdf}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#B91C1C] bg-white text-[#B91C1C] text-xs sm:text-sm font-semibold hover:bg-red-50 cursor-pointer whitespace-nowrap"
            >
              {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
              Download PDF
            </button>

            <button
              type="button"
              onClick={handleDownloadCsv}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#1E3A8A] bg-white text-[#1E3A8A] text-xs sm:text-sm font-semibold hover:bg-blue-50 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Download CSV
            </button>

            <button
              type="button"
              onClick={() => setShowSendModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Send className="w-4 h-4 text-[#FACC15]" />
              Send Monthly 201 Report
            </button>
          </div>
        </div>

        {/* Month & Year Selectors */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-100">
          <div className="flex items-center gap-2">
            <label htmlFor="report-201-month" className="text-xs font-semibold text-stone-600">
              माह (Month):
            </label>
            <select
              id="report-201-month"
              value={selectedMonthNum}
              onChange={(e) => setSelectedMonthNum(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-300 bg-[#FFFBEB] text-sm font-semibold text-[#172554]"
            >
              {HINDI_MONTHS.map((label, idx) => {
                const mm = String(idx + 1).padStart(2, '0');
                return (
                  <option key={mm} value={mm}>
                    {label} ({mm})
                  </option>
                );
              })}
            </select>
          </div>

          <div className="flex items-center gap-2">
            <label htmlFor="report-201-year" className="text-xs font-semibold text-stone-600">
              वर्ष (Year):
            </label>
            <select
              id="report-201-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-stone-300 bg-[#FFFBEB] text-sm font-semibold text-[#172554] font-mono-num"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  {yr}
                </option>
              ))}
            </select>
          </div>

          {queryLoading && (
            <span className="inline-flex items-center gap-1.5 text-xs text-stone-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#B91C1C]" />
              रिकॉर्ड लोड हो रहे हैं...
            </span>
          )}
        </div>

        {exportError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-medium text-[#B91C1C]">
            {exportError}
          </div>
        )}
      </div>

      {/* Printable / PDF Exportable 201 Report Surface */}
      <div
        ref={report201Ref}
        style={{ backgroundColor: '#FFFFFF', borderColor: '#D4AF37', color: '#1C1917' }}
        className="border rounded-2xl p-5 sm:p-7 shadow-sm space-y-6"
      >
        {/* Report Header */}
        <div
          style={{ borderBottom: '2px solid #D4AF37', paddingBottom: '14px' }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div>
            <h4 style={{ color: '#B91C1C' }} className="text-xl font-extrabold">
              ॐ {appConfig.mandalName}
            </h4>
            <p style={{ color: '#1E3A8A' }} className="text-sm font-bold mt-0.5">
              मासिक ₹{appConfig.monthlyFeeAmount} योगदान रिपोर्ट — {monthTitle}
            </p>
          </div>
          <div style={{ color: '#57534E' }} className="text-xs font-mono-num">
            UPI: {appConfig.upiId} ({appConfig.upiRecipientHindi})
          </div>
        </div>

        {/* Summary Totals Strip */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #D4AF37' }} className="rounded-xl p-4">
            <div className="flex items-center justify-between">
              <p style={{ color: '#57534E' }} className="text-xs font-semibold">
                कुल सदस्य (Total Members)
              </p>
              <Users className="w-4 h-4" style={{ color: '#1E3A8A' }} />
            </div>
            <p style={{ color: '#1E3A8A' }} className="text-2xl sm:text-3xl font-bold font-mono-num mt-1">
              {summary.totalMembers}
            </p>
            <p style={{ color: '#57534E' }} className="text-xs mt-1.5">
              मासिक शुल्क: ₹{appConfig.monthlyFeeAmount} प्रति सदस्य
            </p>
          </div>

          <div style={{ backgroundColor: '#ECFDF5', border: '1px solid #A7F3D0' }} className="rounded-xl p-4">
            <div className="flex items-center justify-between">
              <p style={{ color: '#065F46' }} className="text-xs font-semibold">
                जमा सदस्य एवं राशि (Paid)
              </p>
              <CheckCircle2 className="w-4 h-4" style={{ color: '#047857' }} />
            </div>
            <p style={{ color: '#047857' }} className="text-2xl sm:text-3xl font-bold font-mono-num mt-1">
              {summary.paidCount} सदस्य · {formatINR(summary.totalCollected)}
            </p>
            <p style={{ color: '#065F46' }} className="text-xs mt-1.5">
              सफलतापूर्वक प्राप्त राशि
            </p>
          </div>

          <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA' }} className="rounded-xl p-4">
            <div className="flex items-center justify-between">
              <p style={{ color: '#991B1B' }} className="text-xs font-semibold">
                बाकी सदस्य एवं बकाया (Unpaid)
              </p>
              <Clock className="w-4 h-4" style={{ color: '#B91C1C' }} />
            </div>
            <p style={{ color: '#B91C1C' }} className="text-2xl sm:text-3xl font-bold font-mono-num mt-1">
              {summary.unpaidCount} सदस्य · {formatINR(summary.totalPending)}
            </p>
            <p style={{ color: '#991B1B' }} className="text-xs mt-1.5">
              लंबित योगदान राशि
            </p>
          </div>
        </div>

        {/* Two Clear Lists: Paid & Unpaid */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Paid List */}
          <div className="border border-emerald-200 rounded-xl overflow-hidden">
            <div
              style={{ backgroundColor: '#ECFDF5', borderBottom: '1px solid #A7F3D0' }}
              className="px-4 py-3 flex items-center justify-between"
            >
              <h5 style={{ color: '#065F46' }} className="text-sm sm:text-base font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                जमा सदस्य सूची — Paid ({paidRows.length})
              </h5>
              <span style={{ color: '#047857' }} className="text-xs font-bold font-mono-num">
                {formatINR(summary.totalCollected)}
              </span>
            </div>

            {paidRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-stone-500">
                इस माह में कोई जमा (Paid) रिकॉर्ड नहीं है।
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', color: '#44403C' }} className="border-b border-stone-200">
                      <th className="py-2.5 px-3">सदस्य व ID/इकाई</th>
                      <th className="py-2.5 px-3">दिनांक</th>
                      <th className="py-2.5 px-3 text-right">राशि</th>
                      <th className="py-2.5 px-3 text-right">स्थिति</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {paidRows.map((row) => (
                      <tr key={row.memberId}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold" style={{ color: '#172554' }}>
                            {row.memberName}
                          </div>
                          <div className="text-[11px] font-mono-num" style={{ color: '#78716C' }}>
                            {row.unit} · ID: {row.memberId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-xs">
                          <div>{row.paymentDate}</div>
                          <div className="text-[10px]" style={{ color: '#78716C' }}>
                            {row.paymentMode}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold" style={{ color: '#047857' }}>
                          {formatINR(row.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            style={{ color: '#047857', backgroundColor: '#ECFDF5' }}
                            className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold"
                          >
                            Paid
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Unpaid List */}
          <div className="border border-red-200 rounded-xl overflow-hidden">
            <div
              style={{ backgroundColor: '#FEF2F2', borderBottom: '1px solid #FECACA' }}
              className="px-4 py-3 flex items-center justify-between"
            >
              <h5 style={{ color: '#991B1B' }} className="text-sm sm:text-base font-bold flex items-center gap-1.5">
                <Clock className="w-4 h-4" />
                बाकी सदस्य सूची — Unpaid ({unpaidRows.length})
              </h5>
              <span style={{ color: '#B91C1C' }} className="text-xs font-bold font-mono-num">
                {formatINR(summary.totalPending)}
              </span>
            </div>

            {unpaidRows.length === 0 ? (
              <div className="p-6 text-center text-xs text-emerald-700 font-semibold">
                सभी सक्रिय सदस्यों का इस माह का ₹{appConfig.monthlyFeeAmount} योगदान जमा हो चुका है!
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr style={{ backgroundColor: '#F8FAFC', color: '#44403C' }} className="border-b border-stone-200">
                      <th className="py-2.5 px-3">सदस्य व ID/इकाई</th>
                      <th className="py-2.5 px-3">दिनांक</th>
                      <th className="py-2.5 px-3 text-right">राशि</th>
                      <th className="py-2.5 px-3 text-right">स्थिति</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {unpaidRows.map((row) => (
                      <tr key={row.memberId}>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold" style={{ color: '#172554' }}>
                            {row.memberName}
                          </div>
                          <div className="text-[11px] font-mono-num" style={{ color: '#78716C' }}>
                            {row.unit} · ID: {row.memberId}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 font-mono-num text-xs" style={{ color: '#78716C' }}>
                          {row.paymentDate}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono-num font-bold" style={{ color: '#B91C1C' }}>
                          {formatINR(row.amount)}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <span
                            style={{ color: '#B91C1C', backgroundColor: '#FEF2F2' }}
                            className="inline-block px-2 py-0.5 rounded-md text-[11px] font-bold"
                          >
                            Unpaid
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Automation Settings Card (Admin & View-Only Status) */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <h4 className="text-base sm:text-lg font-bold text-[#172554] flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-[#B91C1C]" />
              मासिक ऑटो-रिपोर्ट शेड्यूल (1st-of-Month Automation)
            </h4>
            <p className="text-xs sm:text-sm text-stone-500">
              हर माह की 1 तारीख को पिछले माह के ₹{appConfig.monthlyFeeAmount} योगदान रिकॉर्ड की रिपोर्ट स्वतः तैयार करके भेजें
            </p>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={automation.autoSendEnabled}
            disabled={!isAdmin || savingAutomation}
            onClick={handleToggleAutomation}
            className={`relative inline-flex h-7 w-13 shrink-0 items-center rounded-full border transition-colors ${
              !isAdmin ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
            } ${
              automation.autoSendEnabled
                ? 'bg-[#B91C1C] border-[#B91C1C]'
                : 'bg-stone-200 border-stone-300'
            }`}
          >
            <span
              className={`inline-block h-5 w-5 transform rounded-full bg-white shadow-sm transition-transform ${
                automation.autoSendEnabled ? 'translate-x-7' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-stone-100 text-xs sm:text-sm">
          <div className="bg-[#FDF9F0] border border-[#D4AF37]/40 rounded-xl p-3.5 space-y-1.5">
            <p className="font-semibold text-[#172554]">
              स्थिति:{' '}
              <span className={automation.autoSendEnabled ? 'text-emerald-700' : 'text-stone-600'}>
                {automation.autoSendEnabled ? 'चालू (Active — 1st of every month)' : 'बंद (Paused)'}
              </span>
            </p>
            <p className="text-xs text-stone-600">
              अगला शेड्यूल: <strong className="text-[#B91C1C]">{nextScheduleDate}</strong> ({formatMonthLabel(currentKey)} के लिए)
            </p>
            <p className="text-xs text-stone-500">
              चयनित माध्यम:{' '}
              <strong>
                {automation.deliveryChannel === 'both'
                  ? 'WhatsApp + Email'
                  : automation.deliveryChannel === 'email'
                  ? 'Email'
                  : 'WhatsApp'}
              </strong>{' '}
              · सहेजे गए प्राप्तकर्ता: {automation.whatsappRecipients.length} WhatsApp,{' '}
              {automation.emailRecipients.length} Email
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 justify-start md:justify-end">
            <button
              type="button"
              onClick={() => {
                setSelectedYear(prevMonthKey.slice(0, 4));
                setSelectedMonthNum(prevMonthKey.slice(5, 7));
                setShowSendModal(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#1E3A8A] bg-white text-[#1E3A8A] text-xs sm:text-sm font-semibold hover:bg-blue-50 cursor-pointer"
            >
              <CalendarClock className="w-4 h-4" />
              पिछले माह ({formatMonthLabel(prevMonthKey)}) की रिपोर्ट जांचें/भेजें
            </button>
          </div>
        </div>

        {automationFeedback && (
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800">
            {automationFeedback}
          </div>
        )}
      </div>

      {/* Send Monthly 201 Report Modal (Recipients + WhatsApp + Email + Exports) */}
      {showSendModal &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-labelledby="send-201-report-modal-title"
          >
            <div className="bg-white rounded-2xl max-w-xl w-full p-5 sm:p-6 shadow-xl border border-[#D4AF37]/70 space-y-5 my-8">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3
                    id="send-201-report-modal-title"
                    className="text-lg font-bold text-[#172554] flex items-center gap-2"
                  >
                    <Send className="w-5 h-5 text-[#B91C1C]" />
                    Send Monthly ₹{appConfig.monthlyFeeAmount} Report
                  </h3>
                  <p className="text-xs text-stone-500 mt-0.5">
                    {monthTitle} · {summary.paidCount} जमा ({formatINR(summary.totalCollected)}) ·{' '}
                    {summary.unpaidCount} बाकी ({formatINR(summary.totalPending)})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowSendModal(false)}
                  aria-label="बंद करें"
                  className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg hover:bg-stone-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Delivery Channel Preference */}
              {isAdmin && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-stone-700">
                    ऑटो-सेंड प्रेषण माध्यम (Default Channel)
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'whatsapp', label: 'WhatsApp' },
                        { id: 'email', label: 'Email' },
                        { id: 'both', label: 'दोनों (Both)' },
                      ] as const
                    ).map((ch) => (
                      <button
                        key={ch.id}
                        type="button"
                        onClick={() =>
                          void saveAutomationConfig({
                            ...automation,
                            deliveryChannel: ch.id,
                          })
                        }
                        className={`min-h-[38px] rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          automation.deliveryChannel === ch.id
                            ? 'bg-[#1E3A8A] text-white border-[#1E3A8A]'
                            : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                        }`}
                      >
                        {ch.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Specified Recipients List: WhatsApp */}
              <div className="space-y-2.5 bg-[#FDF9F0] border border-[#D4AF37]/40 rounded-xl p-4">
                <p className="text-xs font-bold text-[#172554]">
                  WhatsApp प्राप्तकर्ता सूची ({automation.whatsappRecipients.length})
                </p>

                {isAdmin && (
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      inputMode="tel"
                      maxLength={16}
                      value={waInput}
                      onChange={(e) => {
                        setWaInput(e.target.value);
                        if (recipientError) setRecipientError(null);
                      }}
                      placeholder="10-अंकीय नंबर (जैसे: 9173207775)"
                      className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs sm:text-sm font-mono-num bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddWaRecipient}
                      className="px-3.5 py-2 rounded-xl bg-[#16A34A] text-white text-xs font-semibold hover:bg-[#15803D] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      जोड़ें
                    </button>
                  </div>
                )}

                {automation.whatsappRecipients.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    कोई WhatsApp नंबर सहेजा नहीं गया है। आप नीचे सामान्य WhatsApp शेयर बटन से भी किसी भी कॉन्टैक्ट को भेज सकते हैं।
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {automation.whatsappRecipients.map((mob) => (
                      <div
                        key={mob}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-white border border-emerald-300 text-xs"
                      >
                        <a
                          href={buildWhatsAppUrl(mob, reportMessageText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-mono-num font-bold text-emerald-700 hover:underline inline-flex items-center gap-1"
                          title="इस नंबर पर WhatsApp रिपोर्ट भेजें"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {mob}
                        </a>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleRemoveWaRecipient(mob)}
                            className="p-0.5 text-stone-400 hover:text-[#B91C1C] cursor-pointer"
                            aria-label={`Remove ${mob}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Specified Recipients List: Email */}
              <div className="space-y-2.5 bg-[#FDF9F0] border border-[#D4AF37]/40 rounded-xl p-4">
                <p className="text-xs font-bold text-[#172554]">
                  Email प्राप्तकर्ता सूची ({automation.emailRecipients.length})
                </p>

                {isAdmin && (
                  <div className="flex gap-2">
                    <input
                      type="email"
                      value={emailInput}
                      onChange={(e) => {
                        setEmailInput(e.target.value);
                        if (recipientError) setRecipientError(null);
                      }}
                      placeholder="ईमेल दर्ज करें (जैसे: bpozest@gmail.com)"
                      className="flex-1 px-3 py-2 rounded-xl border border-stone-300 text-xs sm:text-sm bg-white"
                    />
                    <button
                      type="button"
                      onClick={handleAddEmailRecipient}
                      className="px-3.5 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs font-semibold hover:bg-[#172554] inline-flex items-center gap-1 cursor-pointer shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      जोड़ें
                    </button>
                  </div>
                )}

                {automation.emailRecipients.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    कोई ईमेल पता सहेजा नहीं गया है। ईमेल जोड़ें या सीधे नीचे Email बटन से भेजें।
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {automation.emailRecipients.map((em) => (
                      <div
                        key={em}
                        className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg bg-white border border-blue-200 text-xs"
                      >
                        <span className="font-medium text-[#1E3A8A]">{em}</span>
                        {isAdmin && (
                          <button
                            type="button"
                            onClick={() => handleRemoveEmailRecipient(em)}
                            className="p-0.5 text-stone-400 hover:text-[#B91C1C] cursor-pointer"
                            aria-label={`Remove ${em}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {recipientError && (
                <p className="text-xs font-semibold text-[#B91C1C]">{recipientError}</p>
              )}

              {/* Direct Send & Export Actions */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <a
                  href={buildWhatsAppUrl(
                    automation.whatsappRecipients[0] || '',
                    reportMessageText
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => {
                    if (isAdmin && selectedMonthKey === prevMonthKey) {
                      void saveAutomationConfig({
                        ...automation,
                        lastAutoSentMonthKey: prevMonthKey,
                      });
                    }
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#16A34A] text-white text-xs sm:text-sm font-semibold hover:bg-[#15803D] cursor-pointer"
                >
                  <MessageCircle className="w-4 h-4 shrink-0" />
                  WhatsApp पर भेजें
                </a>

                <a
                  href={mailtoHref}
                  onClick={() => {
                    if (isAdmin && selectedMonthKey === prevMonthKey) {
                      void saveAutomationConfig({
                        ...automation,
                        lastAutoSentMonthKey: prevMonthKey,
                      });
                    }
                  }}
                  className="min-h-[44px] flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172554] cursor-pointer"
                >
                  <Mail className="w-4 h-4 shrink-0" />
                  Email द्वारा भेजें
                </a>

                <button
                  type="button"
                  onClick={handleDownloadCsv}
                  className="min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-stone-300 bg-white text-stone-800 text-xs sm:text-sm font-semibold hover:bg-stone-50 cursor-pointer"
                >
                  <Download className="w-4 h-4 shrink-0" />
                  CSV डाउनलोड करें
                </button>

                <button
                  type="button"
                  onClick={() => void handleCopyReportText()}
                  className="min-h-[42px] flex items-center justify-center gap-2 px-4 py-2 rounded-xl border border-stone-300 bg-white text-stone-800 text-xs sm:text-sm font-semibold hover:bg-stone-50 cursor-pointer"
                >
                  {copiedReportText ? (
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <Copy className="w-4 h-4 shrink-0" />
                  )}
                  {copiedReportText ? 'रिपोर्ट कॉपी हो गई!' : 'रिपोर्ट टेक्स्ट कॉपी करें'}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
