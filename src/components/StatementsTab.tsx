import React, { useEffect, useMemo, useRef, useState } from 'react';
import { jsPDF } from 'jspdf';
import { toPng } from 'html-to-image';
import { FileDown, Loader2, MessageCircle, Send } from 'lucide-react';
import { AppConfig, Contribution, Donation, Expense, Member } from '../types';
import {
  buildWhatsAppUrl,
  formatINR,
  formatMonthLabel,
  getCurrentMonthKey,
  getPaymentModeLabel,
  getRecentMonthKeys,
} from '../utils/helpers';
import { Monthly201ReportSection } from './Monthly201ReportSection';

interface StatementsTabProps {
  isAdmin: boolean;
  appConfig: AppConfig;
  members: Member[];
  contributions: Contribution[];
  donations: Donation[];
  expenses: Expense[];
  open201Signal?: number;
}

export const StatementsTab: React.FC<StatementsTabProps> = ({
  isAdmin,
  appConfig,
  members,
  contributions,
  donations,
  expenses,
  open201Signal = 0,
}) => {
  const [viewMode, setViewMode] = useState<'monthly' | 'yearly' | 'report201'>('monthly');
  const [selectedMonth, setSelectedMonth] = useState(getCurrentMonthKey());
  const [selectedYear, setSelectedYear] = useState(getCurrentMonthKey().slice(0, 4));
  const [exportingPdf, setExportingPdf] = useState(false);
  const [sendModalSignal, setSendModalSignal] = useState(0);

  useEffect(() => {
    if (open201Signal > 0) {
      setViewMode('report201');
    }
  }, [open201Signal]);

  const reportRef = useRef<HTMLDivElement>(null);

  const monthOptions = useMemo(() => getRecentMonthKeys(24), []);
  const yearOptions = useMemo(() => {
    const years = new Set<string>();
    const currentYear = new Date().getFullYear();
    years.add(String(currentYear));
    years.add(String(currentYear - 1));
    contributions.forEach((c) => years.add(c.monthKey.slice(0, 4)));
    donations.forEach((d) => years.add(d.monthKey.slice(0, 4)));
    expenses.forEach((e) => years.add(e.monthKey.slice(0, 4)));
    return Array.from(years).sort((a, b) => b.localeCompare(a));
  }, [contributions, donations, expenses]);

  const periodMatch = (monthKey: string) =>
    viewMode === 'monthly' ? monthKey === selectedMonth : monthKey.startsWith(`${selectedYear}-`);

  const report = useMemo(() => {
    const periodContribs = contributions.filter((c) => periodMatch(c.monthKey));
    const paidContribs = periodContribs.filter((c) => c.status === 'paid');
    const cashContrib = paidContribs
      .filter((c) => c.paymentMode === 'cash')
      .reduce((s, c) => s + (c.amount || 0), 0);
    const onlineContrib = paidContribs
      .filter((c) => c.paymentMode === 'online')
      .reduce((s, c) => s + (c.amount || 0), 0);

    const periodDonations = donations.filter((d) => periodMatch(d.monthKey));
    const moneyDonations = periodDonations.filter((d) => d.donationType === 'money');
    const vastuDonations = periodDonations.filter((d) => d.donationType === 'item');
    const cashDonations = moneyDonations
      .filter((d) => d.paymentMode === 'cash')
      .reduce((s, d) => s + (d.amount || 0), 0);
    const onlineDonations = moneyDonations
      .filter((d) => d.paymentMode === 'online')
      .reduce((s, d) => s + (d.amount || 0), 0);

    const periodExpenses = expenses.filter((e) => periodMatch(e.monthKey));
    const cashExpenses = periodExpenses
      .filter((e) => e.paymentMode === 'cash')
      .reduce((s, e) => s + (e.amount || 0), 0);
    const onlineExpenses = periodExpenses
      .filter((e) => e.paymentMode === 'online')
      .reduce((s, e) => s + (e.amount || 0), 0);

    const totalCashIn = cashContrib + cashDonations;
    const totalOnlineIn = onlineContrib + onlineDonations;
    const totalCollection = totalCashIn + totalOnlineIn;
    const totalExpense = cashExpenses + onlineExpenses;
    const netPeriodBalance = totalCollection - totalExpense;

    // Pending Dues
    const activeMembers = members.filter((m) => m.isActive);
    let pendingDues: { memberName: string; village: string; detail: string }[] = [];
    if (viewMode === 'monthly') {
      const paidIds = new Set(paidContribs.map((c) => c.memberId));
      pendingDues = activeMembers
        .filter((m) => !paidIds.has(m.id))
        .map((m) => ({
          memberName: m.name,
          village: m.village,
          detail: `₹${appConfig.monthlyFeeAmount} बाकी (${formatMonthLabel(selectedMonth)})`,
        }));
    } else {
      const monthsInYear = Array.from({ length: 12 }, (_, idx) => {
        const mm = String(idx + 1).padStart(2, '0');
        return `${selectedYear}-${mm}`;
      }).filter((mk) => mk <= getCurrentMonthKey());

      pendingDues = activeMembers
        .map((m) => {
          const unpaidMonths = monthsInYear.filter(
            (mk) =>
              !paidContribs.some((c) => c.memberId === m.id && c.monthKey === mk)
          );
          if (unpaidMonths.length === 0) return null;
          return {
            memberName: m.name,
            village: m.village,
            detail: `${unpaidMonths.length} माह बाकी (₹${unpaidMonths.length * appConfig.monthlyFeeAmount})`,
          };
        })
        .filter((x): x is { memberName: string; village: string; detail: string } => x !== null);
    }

    return {
      paidContribs,
      moneyDonations,
      vastuDonations,
      periodExpenses,
      totalCashIn,
      totalOnlineIn,
      totalCollection,
      cashExpenses,
      onlineExpenses,
      totalExpense,
      netPeriodBalance,
      pendingDues,
    };
  }, [
    contributions,
    donations,
    expenses,
    members,
    viewMode,
    selectedMonth,
    selectedYear,
    appConfig.monthlyFeeAmount,
  ]);

  const periodTitle =
    viewMode === 'monthly' ? formatMonthLabel(selectedMonth) : `वार्षिक रिपोर्ट ${selectedYear}`;

  const handleDownloadPdf = async () => {
    if (!reportRef.current) return;
    setExportingPdf(true);
    try {
      const dataUrl = await toPng(reportRef.current, {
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

      pdf.save(
        `Otla_Bavsi_Report_${viewMode === 'monthly' ? selectedMonth : selectedYear}.pdf`
      );
    } catch (err) {
      alert(err instanceof Error ? err.message : 'PDF डाउनलोड में त्रुटि हुई');
    } finally {
      setExportingPdf(false);
    }
  };

  const handleShareWhatsApp = () => {
    const msg = [
      `🙏 *ओटला बावसी मित्र मंडल पाटीदार, नयागांव* 🙏`,
      `📊 *${periodTitle} हिसाब सारांश*`,
      ``,
      `💰 *कुल संग्रह (Collection):* ${formatINR(report.totalCollection)}`,
      `   • नकद आवक: ${formatINR(report.totalCashIn)}`,
      `   • ऑनलाइन UPI आवक: ${formatINR(report.totalOnlineIn)}`,
      ``,
      `🧾 *कुल खर्च (Expenses):* ${formatINR(report.totalExpense)}`,
      `   • नकद खर्च: ${formatINR(report.cashExpenses)}`,
      `   • ऑनलाइन खर्च: ${formatINR(report.onlineExpenses)}`,
      ``,
      `🏦 *अवधि शुद्ध बचत:* ${formatINR(report.netPeriodBalance)}`,
      `🎁 *वस्तु दान:* ${report.vastuDonations.length} भेंट`,
      `⏳ *बाकी सदस्य:* ${report.pendingDues.length}`,
      ``,
      `प्राप्तकर्ता: ${appConfig.upiRecipientHindi} · UPI: ${appConfig.upiId}`,
    ].join('\n');

    window.location.assign(buildWhatsAppUrl('', msg));
  };

  return (
    <div className="space-y-5">
      {/* Filter & Export Controls */}
      <div className="bg-white border border-[#D4AF37]/60 rounded-2xl p-5 shadow-sm space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-[#172554]">
              मासिक एवं वार्षिक रिपोर्ट (Statements)
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 mt-0.5">
              संग्रह, खर्च, नकद बनाम ऑनलाइन विवरण, बाकी सदस्य एवं वस्तु दान की संपूर्ण रिपोर्ट
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setViewMode('report201');
                setSendModalSignal((n) => n + 1);
              }}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#1E3A8A] text-white text-xs sm:text-sm font-semibold hover:bg-[#172554] cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Send className="w-4 h-4 text-[#FACC15]" />
              Send Monthly 201 Report
            </button>
            {viewMode !== 'report201' && (
              <>
                <button
                  type="button"
                  onClick={handleDownloadPdf}
                  disabled={exportingPdf}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#B91C1C] text-white text-xs sm:text-sm font-semibold hover:bg-[#991B1B] cursor-pointer whitespace-nowrap"
                >
                  {exportingPdf ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileDown className="w-4 h-4" />}
                  Download PDF Statement
                </button>
                <button
                  type="button"
                  onClick={handleShareWhatsApp}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#16A34A] text-white text-xs sm:text-sm font-semibold hover:bg-[#15803D] cursor-pointer whitespace-nowrap"
                >
                  <MessageCircle className="w-4 h-4" />
                  Share Summary on WhatsApp
                </button>
              </>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-1 p-1 bg-stone-100 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('monthly')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                viewMode === 'monthly'
                  ? 'bg-white text-[#172554] shadow-sm'
                  : 'text-stone-600'
              }`}
            >
              मासिक (Monthly)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('yearly')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                viewMode === 'yearly'
                  ? 'bg-white text-[#172554] shadow-sm'
                  : 'text-stone-600'
              }`}
            >
              वार्षिक (Yearly)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('report201')}
              className={`min-h-[38px] px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer ${
                viewMode === 'report201'
                  ? 'bg-[#B91C1C] text-white shadow-sm'
                  : 'text-stone-600 hover:text-[#172554]'
              }`}
            >
              ₹{appConfig.monthlyFeeAmount} रिपोर्ट (201 Report)
            </button>
          </div>

          {viewMode === 'monthly' && (
            <select
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 bg-[#FFFBEB] text-sm font-semibold text-[#172554]"
            >
              {monthOptions.map((mk) => (
                <option key={mk} value={mk}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          )}

          {viewMode === 'yearly' && (
            <select
              value={selectedYear}
              onChange={(e) => setSelectedYear(e.target.value)}
              className="min-h-[42px] px-3.5 py-2 rounded-xl border border-stone-300 bg-[#FFFBEB] text-sm font-semibold text-[#172554] font-mono-num"
            >
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>
                  वर्ष {yr}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {viewMode === 'report201' ? (
        <Monthly201ReportSection
          isAdmin={isAdmin}
          appConfig={appConfig}
          members={members}
          contributions={contributions}
          openSendModalSignal={sendModalSignal}
        />
      ) : (
      /* Printable / PDF Exportable Statement Surface (explicit hex colors) */
      <div
        ref={reportRef}
        style={{ backgroundColor: '#FFFFFF', borderColor: '#D4AF37', color: '#1C1917' }}
        className="border rounded-2xl p-5 sm:p-7 shadow-sm space-y-6"
      >
        {/* Statement Header */}
        <div
          style={{ borderBottom: '2px solid #D4AF37', paddingBottom: '14px' }}
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2"
        >
          <div>
            <h3 style={{ color: '#B91C1C' }} className="text-xl font-extrabold">
              ॐ ओटला बावसी मित्र मंडल पाटीदार, नयागांव
            </h3>
            <p style={{ color: '#1E3A8A' }} className="text-sm font-bold mt-0.5">
              वित्तीय विवरण पत्र — {periodTitle}
            </p>
          </div>
          <div style={{ color: '#57534E' }} className="text-xs font-mono-num">
            UPI: {appConfig.upiId} ({appConfig.upiRecipientHindi})
          </div>
        </div>

        {/* Financial Breakdown Grid */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div style={{ backgroundColor: '#FFFBEB', border: '1px solid #D4AF37' }} className="rounded-xl p-4">
            <p style={{ color: '#57534E' }} className="text-xs font-semibold">कुल संग्रह (Total Collection)</p>
            <p style={{ color: '#1E3A8A' }} className="text-2xl font-bold font-mono-num mt-1">
              {formatINR(report.totalCollection)}
            </p>
            <p style={{ color: '#44403C' }} className="text-xs mt-2 font-mono-num">
              नकद: {formatINR(report.totalCashIn)} · ऑनलाइन: {formatINR(report.totalOnlineIn)}
            </p>
          </div>

          <div style={{ backgroundColor: '#FEF2F2', border: '1px solid #FECACA' }} className="rounded-xl p-4">
            <p style={{ color: '#57534E' }} className="text-xs font-semibold">कुल खर्च (Total Expenses)</p>
            <p style={{ color: '#B91C1C' }} className="text-2xl font-bold font-mono-num mt-1">
              {formatINR(report.totalExpense)}
            </p>
            <p style={{ color: '#44403C' }} className="text-xs mt-2 font-mono-num">
              नकद: {formatINR(report.cashExpenses)} · ऑनलाइन: {formatINR(report.onlineExpenses)}
            </p>
          </div>

          <div style={{ backgroundColor: '#1E3A8A', color: '#FFFFFF' }} className="rounded-xl p-4">
            <p style={{ color: '#DBEAFE' }} className="text-xs font-semibold">अवधि शुद्ध बचत (Net Period)</p>
            <p style={{ color: '#FACC15' }} className="text-2xl font-bold font-mono-num mt-1">
              {formatINR(report.netPeriodBalance)}
            </p>
            <p style={{ color: '#DBEAFE' }} className="text-xs mt-2">
              मासिक रसीदें: {report.paidContribs.length} · विशेष राशि दान: {report.moneyDonations.length}
            </p>
          </div>
        </div>

        {/* Expenses Table */}
        <div className="space-y-2">
          <h4 style={{ color: '#1E3A8A' }} className="text-base font-bold">
            खर्च सूची ({report.periodExpenses.length})
          </h4>
          {report.periodExpenses.length === 0 ? (
            <p style={{ color: '#78716C' }} className="text-xs">इस अवधि में कोई खर्च नहीं है।</p>
          ) : (
            <div className="overflow-x-auto border border-stone-200 rounded-xl">
              <table className="w-full text-left border-collapse text-xs sm:text-sm">
                <thead>
                  <tr style={{ backgroundColor: '#FFFBEB', color: '#44403C' }} className="border-b border-stone-200">
                    <th className="py-2.5 px-3">विवरण</th>
                    <th className="py-2.5 px-3">श्रेणी</th>
                    <th className="py-2.5 px-3">माध्यम</th>
                    <th className="py-2.5 px-3">दिनांक</th>
                    <th className="py-2.5 px-3 text-right">राशि</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {report.periodExpenses.map((exp) => (
                    <tr key={exp.id}>
                      <td className="py-2 px-3 font-medium">{exp.title}</td>
                      <td className="py-2 px-3">{exp.category}</td>
                      <td className="py-2 px-3">{getPaymentModeLabel(exp.paymentMode)}</td>
                      <td className="py-2 px-3 font-mono-num">{exp.date}</td>
                      <td className="py-2 px-3 text-right font-mono-num font-bold" style={{ color: '#B91C1C' }}>
                        {formatINR(exp.amount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Two-column Pending Dues & Vastu Daan */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Pending Dues */}
          <div className="border border-stone-200 rounded-xl p-4 space-y-2">
            <h4 style={{ color: '#B91C1C' }} className="text-sm font-bold">
              बाकी मासिक ₹{appConfig.monthlyFeeAmount} सदस्य ({report.pendingDues.length})
            </h4>
            {report.pendingDues.length === 0 ? (
              <p className="text-xs text-emerald-700 font-semibold">सभी सक्रिय सदस्यों का योगदान जमा है!</p>
            ) : (
              <ul className="divide-y divide-stone-100 text-xs sm:text-sm">
                {report.pendingDues.map((p, idx) => (
                  <li key={`${p.memberName}_${idx}`} className="py-2 flex items-center justify-between gap-2">
                    <span className="font-semibold">{p.memberName} ({p.village})</span>
                    <span className="font-mono-num text-amber-800">{p.detail}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Vastu Daan List */}
          <div className="border border-stone-200 rounded-xl p-4 space-y-2">
            <h4 style={{ color: '#1E3A8A' }} className="text-sm font-bold">
              वस्तु दान विवरण ({report.vastuDonations.length})
            </h4>
            {report.vastuDonations.length === 0 ? (
              <p style={{ color: '#78716C' }} className="text-xs">इस अवधि में कोई वस्तु दान दर्ज नहीं है।</p>
            ) : (
              <ul className="divide-y divide-stone-100 text-xs sm:text-sm">
                {report.vastuDonations.map((v) => (
                  <li key={v.id} className="py-2 space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold">{v.donorName} ({v.village})</span>
                      <span className="font-mono-num text-xs text-stone-500">{v.date}</span>
                    </div>
                    <p className="text-xs text-[#B91C1C] font-semibold">
                      {v.itemName} — {v.itemQuantity}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
      )}
    </div>
  );
};
