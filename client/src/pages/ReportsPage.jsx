import { useCallback, useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  BarChart3,
  FileSpreadsheet,
  FileText,
  IndianRupee,
  ShoppingBag,
  Percent,
  TrendingUp,
} from 'lucide-react';
import { apiFetch } from '../api/client.js';
import { useLanguage } from '../i18n/LanguageContext.jsx';
import { useSettings } from '../context/SettingsContext.jsx';
import { getLocalizedPayment } from '../i18n/translations.js';
import { formatCurrency } from '../utils/imageCompress.js';

export default function ReportsPage() {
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
      const res = await apiFetch(`/api/reports?${params.toString()}`);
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

    const summaryRows = [
      { Metric: 'Shop Name', Value: settings.shop_name },
      { Metric: 'Period', Value: `${report.startDate} to ${report.endDate}` },
      { Metric: 'Total Orders', Value: report.summary.totalOrders },
      { Metric: 'Cancelled Orders', Value: report.summary.cancelledOrders },
      { Metric: 'Gross Sales', Value: report.summary.grossSales },
      { Metric: 'Total Discount', Value: report.summary.totalDiscount },
      { Metric: 'Total Tax', Value: report.summary.totalTax },
      { Metric: 'Net Revenue', Value: report.summary.netRevenue },
      { Metric: 'Average Order Value', Value: report.summary.avgOrderValue },
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(summaryRows), 'Summary');

    const dateRows = (report.dateWiseSales || []).map((d) => ({
      Date: d.display_date || d.order_date,
      Orders: d.order_count,
      Subtotal: d.subtotal,
      Discount: d.discount_amount,
      Tax: d.tax_amount,
      Revenue: d.revenue,
      Cash: d.cash_total,
      UPI: d.upi_total,
      Card: d.card_total,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dateRows), 'Date-Wise Sales');

    const itemRows = (report.bestSellingItems || []).map((i) => ({
      Item: i.item_name,
      Quantity_Sold: i.total_qty,
      Orders_Count: i.order_count,
      Revenue: i.total_revenue,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(itemRows), 'Best Selling Items');

    const orderRows = (report.orders || []).map((o) => ({
      Order_No: o.order_number,
      Bill_No: o.bill_number,
      Date: o.display_date,
      Time: o.display_time,
      Customer: o.customer_name || '',
      Type: o.order_type,
      Payment_Method: o.payment_method,
      Payment_Status: o.payment_status,
      Kitchen_Status: o.kitchen_status,
      Items: o.items_summary || '',
      Subtotal: o.subtotal,
      Discount: o.discount_amount,
      Total: o.grand_total,
    }));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(orderRows), 'Orders');

    XLSX.writeFile(wb, `mashhoor-jalebi-sales-${report.startDate}-to-${report.endDate}.xlsx`);
  };

  const exportPdf = () => {
    if (!report) return;
    const doc = new jsPDF();
    doc.setFontSize(16);
    doc.setTextColor(91, 14, 20);
    doc.text(settings.shop_name || "Famous Haryana's Mashhoor Jalebi", 14, 18);

    doc.setFontSize(10);
    doc.setTextColor(80, 50, 30);
    doc.text(
      `Sales Report (${report.startDate} to ${report.endDate})`,
      14,
      25
    );

    autoTable(doc, {
      startY: 31,
      head: [['Metric', 'Value']],
      body: [
        ['Total Orders', String(report.summary.totalOrders)],
        ['Cancelled Orders', String(report.summary.cancelledOrders)],
        ['Gross Sales', `Rs. ${report.summary.grossSales}`],
        ['Total Discount', `Rs. ${report.summary.totalDiscount}`],
        ['Net Revenue', `Rs. ${report.summary.netRevenue}`],
        ['Average Order Value', `Rs. ${report.summary.avgOrderValue}`],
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
      head: [['Best Selling Item', 'Qty Sold', 'Orders', 'Revenue']],
      body: (report.bestSellingItems || []).map((i) => [
        i.item_name,
        String(i.total_qty),
        String(i.order_count),
        `Rs. ${i.total_revenue}`,
      ]),
      headStyles: { fillColor: [91, 14, 20] },
    });

    if (report.dateWiseSales?.length) {
      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 8,
        head: [['Date', 'Orders', 'Cash', 'UPI', 'Card', 'Revenue']],
        body: report.dateWiseSales.map((d) => [
          d.display_date || d.order_date,
          String(d.order_count),
          `Rs. ${d.cash_total}`,
          `Rs. ${d.upi_total}`,
          `Rs. ${d.card_total}`,
          `Rs. ${d.revenue}`,
        ]),
        headStyles: { fillColor: [74, 37, 17] },
      });
    }

    doc.save(`mashhoor-jalebi-report-${report.startDate}-to-${report.endDate}.pdf`);
  };

  const summary = report?.summary || {
    totalOrders: 0,
    cancelledOrders: 0,
    grossSales: 0,
    totalDiscount: 0,
    netRevenue: 0,
    avgOrderValue: 0,
  };

  const maxItemRev = Math.max(
    1,
    ...(report?.bestSellingItems || []).map((i) => Number(i.total_revenue || 0))
  );

  return (
    <div className="space-y-5 animate-fade-up">
      {/* Header + Period Controls + Exports */}
      <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#4A2511]/15 shadow-xs space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-bold text-xl text-[#5B0E14]">{t.reports.title}</h2>
            <p className="text-xs sm:text-sm text-[#4A2511]/70">
              {t.reports.subtitle} {report ? `(${report.startDate} → ${report.endDate})` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!report}
              onClick={exportExcel}
              className="px-3.5 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
            >
              <FileSpreadsheet className="w-4 h-4" />
              {t.reports.exportExcel}
            </button>
            <button
              type="button"
              disabled={!report}
              onClick={exportPdf}
              className="px-3.5 py-2.5 rounded-xl bg-[#5B0E14] hover:bg-[#43090E] text-[#FDE68A] text-xs sm:text-sm font-bold flex items-center gap-1.5 cursor-pointer min-h-[42px] disabled:opacity-50"
            >
              <FileText className="w-4 h-4" />
              {t.reports.exportPdf}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'daily', label: t.reports.daily },
            { id: 'weekly', label: t.reports.weekly },
            { id: 'monthly', label: t.reports.monthly },
            { id: 'custom', label: t.reports.custom },
          ].map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setPeriod(p.id)}
              className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold cursor-pointer min-h-[40px] ${
                period === p.id
                  ? 'bg-[#5B0E14] text-[#FDE68A]'
                  : 'bg-[#FDF6E7] text-[#4A2511] border border-[#4A2511]/20'
              }`}
            >
              {p.label}
            </button>
          ))}

          {period === 'custom' && (
            <div className="flex flex-wrap items-center gap-2 ml-auto">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
              <span className="text-xs font-bold">→</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 rounded-xl bg-[#FDF6E7] border border-[#4A2511]/20 text-sm"
              />
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm font-semibold">
          {error}
        </div>
      )}

      {loading ? (
        <div className="p-10 text-center text-sm text-[#4A2511]/60">{t.common.loading}</div>
      ) : (
        <>
          {/* KPI Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            <SummaryCard
              icon={ShoppingBag}
              label={t.reports.totalOrders}
              value={String(summary.totalOrders)}
            />
            <SummaryCard
              icon={BarChart3}
              label={t.reports.grossSales}
              value={formatCurrency(summary.grossSales, currency)}
            />
            <SummaryCard
              icon={Percent}
              label={t.reports.totalDiscount}
              value={formatCurrency(summary.totalDiscount, currency)}
            />
            <SummaryCard
              icon={IndianRupee}
              label={t.reports.netRevenue}
              value={formatCurrency(summary.netRevenue, currency)}
              highlight
            />
          </div>

          {/* Payment Breakdown & Best Selling Items */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-5 bg-white rounded-2xl border border-[#4A2511]/15 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#4A2511]/10 bg-[#FFFDF8] font-bold text-base text-[#5B0E14]">
                {t.reports.paymentBreakdown}
              </div>
              {!report?.paymentBreakdown?.length ? (
                <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
              ) : (
                <div className="p-4 space-y-2.5">
                  {report.paymentBreakdown.map((p, idx) => (
                    <div
                      key={idx}
                      className="p-3 rounded-xl bg-[#FDF6E7] border border-[#D97706]/25 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-sm text-[#3B1E10]">
                          {getLocalizedPayment(p.payment_method, lang)} •{' '}
                          <span
                            className={
                              p.payment_status === 'Paid' ? 'text-emerald-700' : 'text-amber-700'
                            }
                          >
                            {getLocalizedPayment(p.payment_status, lang)}
                          </span>
                        </div>
                        <div className="text-xs text-[#4A2511]/65">{p.order_count} orders</div>
                      </div>
                      <div className="font-extrabold text-base text-[#5B0E14]">
                        {formatCurrency(p.total_amount, currency)}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-2xl border border-[#4A2511]/15 shadow-xs overflow-hidden">
              <div className="px-5 py-3.5 border-b border-[#4A2511]/10 bg-[#FFFDF8] font-bold text-base text-[#5B0E14] flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-[#D97706]" />
                {t.reports.bestSelling}
              </div>
              {!report?.bestSellingItems?.length ? (
                <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
              ) : (
                <div className="p-4 space-y-3">
                  {report.bestSellingItems.map((item) => {
                    const pct = Math.max(4, Math.round((item.total_revenue / maxItemRev) * 100));
                    return (
                      <div key={item.item_name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs sm:text-sm font-bold">
                          <span>{item.item_name}</span>
                          <span className="text-[#5B0E14]">
                            {item.total_qty} qty • {formatCurrency(item.total_revenue, currency)}
                          </span>
                        </div>
                        <div className="h-2.5 w-full rounded-full bg-[#F6E9CE] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-gradient-to-r from-[#5B0E14] to-[#F59E0B]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* Date-Wise Sales History */}
          <div className="bg-white rounded-2xl border border-[#4A2511]/15 shadow-xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#4A2511]/10 bg-[#FFFDF8] font-bold text-base text-[#5B0E14]">
              {t.reports.dateWiseHistory}
            </div>
            {!report?.dateWiseSales?.length ? (
              <div className="p-8 text-center text-sm text-[#4A2511]/60">{t.common.noData}</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead className="bg-[#FDF6E7] text-[#4A2511] font-bold border-b border-[#4A2511]/15">
                    <tr>
                      <th className="px-4 py-3">{t.common.date}</th>
                      <th className="px-4 py-3">{t.reports.totalOrders}</th>
                      <th className="px-4 py-3">Cash</th>
                      <th className="px-4 py-3">UPI</th>
                      <th className="px-4 py-3">Card</th>
                      <th className="px-4 py-3">{t.common.discount}</th>
                      <th className="px-4 py-3 text-right">{t.reports.netRevenue}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#4A2511]/10">
                    {report.dateWiseSales.map((d) => (
                      <tr key={d.order_date} className="hover:bg-[#FDF6E7]/50">
                        <td className="px-4 py-3 font-bold">{d.display_date || d.order_date}</td>
                        <td className="px-4 py-3">{d.order_count}</td>
                        <td className="px-4 py-3">{formatCurrency(d.cash_total, currency)}</td>
                        <td className="px-4 py-3">{formatCurrency(d.upi_total, currency)}</td>
                        <td className="px-4 py-3">{formatCurrency(d.card_total, currency)}</td>
                        <td className="px-4 py-3">{formatCurrency(d.discount_amount, currency)}</td>
                        <td className="px-4 py-3 text-right font-extrabold text-[#5B0E14]">
                          {formatCurrency(d.revenue, currency)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function SummaryCard({ icon: Icon, label, value, highlight = false }) {
  return (
    <div
      className={`rounded-2xl p-4 border shadow-xs ${
        highlight
          ? 'bg-gradient-to-br from-[#5B0E14] to-[#7A141C] text-[#FDF6E7] border-[#F59E0B]/40'
          : 'bg-white border-[#4A2511]/15 text-[#3B1E10]'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className={`text-xs font-bold ${highlight ? 'text-[#FDE68A]' : 'text-[#4A2511]/70'}`}>
          {label}
        </span>
        <Icon className={`w-4 h-4 ${highlight ? 'text-[#F59E0B]' : 'text-[#5B0E14]'}`} />
      </div>
      <div className="font-extrabold text-xl sm:text-2xl mt-2">{value}</div>
    </div>
  );
}
