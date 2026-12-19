import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import { BarChart3, FileSpreadsheet, FileText, IndianRupee, Globe, Store, AlertCircle } from 'lucide-react';
import { staffFetch } from '../../api/client.js';
import { useLanguage } from '../../i18n/LanguageContext.jsx';
import { useSettings } from '../../context/SettingsContext.jsx';
import { getLocalizedPayment } from '../../i18n/translations.js';
import { formatCurrency } from '../../utils/imageCompress.js';

export default function StaffReportsPage() {
  const { t, lang } = useLanguage();
  const { settings } = useSettings();
  const currency = settings.currency_symbol || '₹';

  const [period, setPeriod] = useState('daily');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ period });
      if (period === 'custom' && startDate && endDate) {
        params.set('startDate', startDate);
        params.set('endDate', endDate);
      }
      const res = await staffFetch(`/api/staff/reports?${params.toString()}`);
      setReport(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [period, startDate, endDate]);

  useEffect(() => {
    if (period === 'custom' && (!startDate || !endDate)) return;
    loadReport();
  }, [period, startDate, endDate, loadReport]);

  const exportExcel = () => {
    if (!report) return;
    const wb = XLSX.utils.book_new();
    const s = report.summary;
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet([
        { Metric: 'Total Orders', Value: s.totalOrders },
        { Metric: 'Cancelled / Rejected', Value: s.cancelledOrders },
        { Metric: 'Online Revenue', Value: s.onlineRevenue },
        { Metric: 'Counter Revenue', Value: s.counterRevenue },
        { Metric: 'Net Revenue', Value: s.netRevenue },
        { Metric: 'Pending Payments', Value: s.pendingPayments },
      ]),
      'Summary'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(
        (report.dateWiseSales || []).map((d) => ({
          Date: d.display_date || d.order_date,
          Orders: d.order_count,
          Online_Revenue: d.online_revenue,
          Counter_Revenue: d.counter_revenue,
          Cash: d.cash_total,
          UPI: d.upi_total,
          Card: d.card_total,
          Total_Revenue: d.revenue,
        }))
      ),
      'Date-Wise Sales'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(report.bestSellingItems || []),
      'Best Selling'
    );
    XLSX.utils.book_append_sheet(
      wb,
      XLSX.utils.json_to_sheet(report.orders || []),
      'Orders'
    );
    XLSX.writeFile(wb, `mashhoor-jalebi-report-${report.startDate}-to-${report.endDate}.xlsx`);
  };

  const exportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFontSize(15);
    doc.text(settings.shop_name || "Famous Haryana's Mashhoor Jalebi", 14, 18);
    doc.setFontSize(10);
    doc.text(`Sales Report (${report.startDate} to ${report.endDate})`, 14, 25);

    const s = report.summary;
    autoTable(doc, {
      startY: 31,
      head: [['Metric', 'Value']],
      body: [
        ['Total Orders', String(s.totalOrders)],
        ['Cancelled / Rejected', String(s.cancelledOrders)],
        ['Online Revenue', `Rs. ${s.onlineRevenue}`],
        ['Counter Revenue', `Rs. ${s.counterRevenue}`],
        ['Pending Payments', `Rs. ${s.pendingPayments}`],
        ['Net Revenue', `Rs. ${s.netRevenue}`],
      ],
      headStyles: { fillColor: [91, 14, 20] },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Payment Method', 'Status', 'Orders', 'Amount']],
      body: (report.paymentBreakdown || []).map((p) => [
        p.payment_method,
        p.payment_status,
        String(p.order_count),
        `Rs. ${p.total_amount}`,
      ]),
      headStyles: { fillColor: [180, 83, 9] },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 8,
      head: [['Product', 'Qty Sold', 'Orders', 'Revenue']],
      body: (report.bestSellingItems || []).map((i) => [
        i.item_name,
        String(i.total_qty),
        String(i.order_count),
        `Rs. ${i.total_revenue}`,
      ]),
      headStyles: { fillColor: [91, 14, 20] },
    });

    doc.save(`mashhoor-jalebi-report-${report.startDate}-to-${report.endDate}.pdf`);
  };

  const s = report?.summary || {
    totalOrders: 0,
    cancelledOrders: 0,
    netRevenue: 0,
    onlineRevenue: 0,
    counterRevenue: 0,
    pendingPayments: 0,
  };

  return (
    <div className="space-y-5 animate-fade-up">
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.reports.title}</h2>
            <p className="text-xs sm:text-sm text-[#4A2511]/70">
              {t.reports.subtitle} {report ? `(${report.startDate} → ${report.endDate})` : ''}
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={!report}
              onClick={exportExcel}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t.reports.exportExcel}
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={exportPdf}
              className="px-3.5 py-2.5 rounded-xl bg-[#5B0E14] text-[#FDE68A] text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <FileText className="w-4 h-4" />
              {t.reports.exportPdf}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {['daily', 'weekly', 'monthly', 'custom'].map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPeriod(p)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer ${
                period === p ? 'bg-[#5B0E14] text-[#FDE68A]' : 'bg-[#FDF6E7] text-[#4A2511]'
              }`}
            >
              {t.reports[p]}
            </button>
          ))}
          {period === 'custom' && (
            <div className="flex gap-2 ml-auto">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FDF6E7] border text-sm"
              />
            </div>
          )}
        </div>
      </div>

      {error && <div className="p-3 rounded-xl bg-red-50 text-red-800 text-sm">{error}</div>}
      {loading ? (
        <div className="p-10 text-center text-sm">{t.common.loading}</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <Card icon={IndianRupee} label={t.reports.netRevenue} value={formatCurrency(s.netRevenue, currency)} highlight />
            <Card icon={Globe} label={t.reports.onlineRevenue} value={formatCurrency(s.onlineRevenue, currency)} />
            <Card icon={Store} label={t.reports.counterRevenue} value={formatCurrency(s.counterRevenue, currency)} />
            <Card icon={BarChart3} label={t.reports.totalOrders} value={`${s.totalOrders} (${s.cancelledOrders} cancelled)`} />
            <Card icon={AlertCircle} label="Pending Payments" value={formatCurrency(s.pendingPayments, currency)} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-2xl border border-[#4A2511]/15 p-4 space-y-2.5">
              <h3 className="font-bold text-base text-[#5B0E14]">{t.reports.paymentBreakdown}</h3>
              {(report?.paymentBreakdown || []).map((p, idx) => (
                <div key={idx} className="p-3 rounded-xl bg-[#FDF6E7] flex justify-between text-sm">
                  <span className="font-bold">
                    {getLocalizedPayment(p.payment_method, lang)} ({getLocalizedPayment(p.payment_status, lang)}) • {p.order_count}
                  </span>
                  <span className="font-extrabold text-[#5B0E14]">
                    {formatCurrency(p.total_amount, currency)}
                  </span>
                </div>
              ))}
            </div>

            <div className="bg-white rounded-2xl border border-[#4A2511]/15 p-4 space-y-2.5">
              <h3 className="font-bold text-base text-[#5B0E14]">{t.reports.bestSelling}</h3>
              {(report?.bestSellingItems || []).map((i) => (
                <div key={i.item_name} className="p-3 rounded-xl bg-[#FDF6E7] flex justify-between text-sm">
                  <span className="font-bold">
                    {i.item_name} ({i.total_qty} qty)
                  </span>
                  <span className="font-extrabold text-[#5B0E14]">
                    {formatCurrency(i.total_revenue, currency)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Card({ icon: Icon, label, value, highlight = false }) {
  return (
    <div
      className={`rounded-2xl p-4 border ${
        highlight ? 'bg-[#5B0E14] text-[#FDE68A] border-[#F59E0B]' : 'bg-white border-[#4A2511]/15'
      }`}
    >
      <div className="flex justify-between items-center text-xs font-bold opacity-85">
        <span>{label}</span>
        <Icon className="w-4 h-4" />
      </div>
      <div className="font-extrabold text-lg mt-2">{value}</div>
    </div>
  );
}
