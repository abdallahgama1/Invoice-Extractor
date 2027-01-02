import React, { useState, useEffect, useMemo, useDeferredValue } from 'react';
import {
  BarChart3,
  ShoppingCart,
  TrendingUp,
  AlertTriangle,
  Download,
  Calendar,
  Loader2,
  ExternalLink,
  Building2,
  Store,
  Flame,
} from 'lucide-react';
import {
  fetchReportsOverview,
  getReportsExportUrl,
  type ReportRange,
  type ReportsOverviewResponse,
} from '@/services/api';
import { normalizeArabic } from '@/services/partnerService';
import { formatMoney } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';

interface ReportsPageProps {
  searchQuery?: string;
  onSelectInvoice?: (id: number) => void;
}

type ReportTab = 'hikes' | 'suppliers' | 'customers';

const formatCompact = (val: number) => {
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(1)}M`;
  if (val >= 1_000) return `${(val / 1_000).toFixed(0)}K`;
  return String(Math.round(val));
};

const formatMonthLabel = (ym: string) => {
  const [y, m] = ym.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const idx = Number(m) - 1;
  return months[idx] ? `${months[idx]} ${y.slice(2)}` : ym;
};

export const ReportsPage: React.FC<ReportsPageProps> = React.memo(({
  searchQuery = '',
  onSelectInvoice,
}) => {
  const [range, setRange] = useState<ReportRange>('ALL');
  const [minChangePct, setMinChangePct] = useState<number>(5);
  const [activeTab, setActiveTab] = useState<ReportTab>('hikes');
  const [data, setData] = useState<ReportsOverviewResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [hoveredMonth, setHoveredMonth] = useState<string | null>(null);

  const deferredSearch = useDeferredValue((searchQuery || '').trim());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    fetchReportsOverview(range, minChangePct)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err?.message || 'Failed to load reports data');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [range, minChangePct]);

  const filteredHikes = useMemo(() => {
    const list = data?.priceHikes || [];
    if (!deferredSearch) return list;
    const qRaw = deferredSearch.toLowerCase();
    const qNorm = normalizeArabic(deferredSearch);
    return list.filter(
      (h) =>
        h.barcode.toLowerCase().includes(qRaw) ||
        h.productName.toLowerCase().includes(qRaw) ||
        normalizeArabic(h.productName).includes(qNorm) ||
        h.supplierName.toLowerCase().includes(qRaw) ||
        normalizeArabic(h.supplierName).includes(qNorm) ||
        h.invoiceNumber.toLowerCase().includes(qRaw)
    );
  }, [data, deferredSearch]);

  const filteredSuppliers = useMemo(() => {
    const list = data?.topSuppliers || [];
    if (!deferredSearch) return list;
    const qRaw = deferredSearch.toLowerCase();
    const qNorm = normalizeArabic(deferredSearch);
    return list.filter(
      (s) =>
        s.code.toLowerCase().includes(qRaw) ||
        s.name.toLowerCase().includes(qRaw) ||
        normalizeArabic(s.name).includes(qNorm)
    );
  }, [data, deferredSearch]);

  const filteredCustomers = useMemo(() => {
    const list = data?.topCustomers || [];
    if (!deferredSearch) return list;
    const qRaw = deferredSearch.toLowerCase();
    const qNorm = normalizeArabic(deferredSearch);
    return list.filter(
      (c) =>
        c.code.toLowerCase().includes(qRaw) ||
        c.name.toLowerCase().includes(qRaw) ||
        normalizeArabic(c.name).includes(qNorm)
    );
  }, [data, deferredSearch]);

  const monthlySeries = data?.monthlySeries || [];
  const maxBarValue = useMemo(() => {
    let m = 1;
    for (const pt of monthlySeries) {
      if (pt.purchases > m) m = pt.purchases;
      if (pt.sales > m) m = pt.sales;
    }
    return m;
  }, [monthlySeries]);

  const hoveredPoint = hoveredMonth
    ? monthlySeries.find((m) => m.month === hoveredMonth) || null
    : null;

  return (
    <div className="space-y-4 w-full pb-12 animate-in fade-in duration-150">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-1">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-bold text-foreground tracking-tight">
              Reports &amp; Price-Hike Insights
            </h1>
            {loading && <Loader2 className="h-4 w-4 animate-spin text-primary" />}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            Track supplier price increases, monthly volume trends, and top suppliers &amp; branches across your archive
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Select value={range} onValueChange={(v) => setRange(v as ReportRange)}>
            <SelectTrigger className="h-9 w-[144px] rounded-xl bg-card border-input text-xs font-medium">
              <Calendar className="w-3.5 h-3.5 text-muted-foreground mr-1 shrink-0" />
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="rounded-xl border-border bg-popover">
              <SelectItem value="ALL" className="text-xs">All Time</SelectItem>
              <SelectItem value="THIS_MONTH" className="text-xs">This Month</SelectItem>
              <SelectItem value="30D" className="text-xs">Last 30 Days</SelectItem>
              <SelectItem value="90D" className="text-xs">Last 90 Days</SelectItem>
              <SelectItem value="THIS_YEAR" className="text-xs">This Year</SelectItem>
            </SelectContent>
          </Select>

          <a
            href={getReportsExportUrl(range, minChangePct)}
            download
            className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold shadow-xs transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Report (.xlsx)</span>
          </a>
        </div>
      </div>

      {error && (
        <div className="p-4 rounded-2xl bg-destructive/10 border border-destructive/25 text-destructive text-xs font-semibold">
          {error}
        </div>
      )}

      {/* 4 Compact Hairline KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <Card className="px-4 py-3.5 rounded-2xl border-border/80 bg-card flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span>Total Purchases</span>
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-foreground">
              {formatMoney(data?.kpis.purchaseTotal ?? 0)}
            </div>
            <div className="text-[11px] font-mono text-muted-foreground">
              {data?.kpis.purchaseCount ?? 0} bills • {data?.kpis.activeSuppliers ?? 0} suppliers
            </div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <ShoppingCart className="h-4 w-4" />
          </div>
        </Card>

        <Card className="px-4 py-3.5 rounded-2xl border-border/80 bg-card flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
              <span>Total Sales</span>
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-foreground">
              {formatMoney(data?.kpis.salesTotal ?? 0)}
            </div>
            <div className="text-[11px] font-mono text-muted-foreground">
              {data?.kpis.salesCount ?? 0} bills • {data?.kpis.activeCustomers ?? 0} branches
            </div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-emerald-500/12 text-emerald-500 flex items-center justify-center shrink-0">
            <TrendingUp className="h-4 w-4" />
          </div>
        </Card>

        <Card className="px-4 py-3.5 rounded-2xl border-border/80 bg-card flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              <span>Price-Hike Alerts</span>
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-foreground">
              {data?.kpis.priceHikeCount ?? 0} SKUs
            </div>
            <div className="text-[11px] font-mono text-muted-foreground">
              Increased ≥ +{minChangePct}% vs baseline
            </div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-amber-500/12 text-amber-500 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-4 w-4" />
          </div>
        </Card>

        <Card className="px-4 py-3.5 rounded-2xl border-border/80 bg-card flex items-center justify-between">
          <div className="space-y-0.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
              <span>Est. Hike Impact</span>
            </div>
            <div className="text-lg font-bold font-mono tabular-nums text-foreground">
              +{formatMoney(data?.kpis.totalHikeImpact ?? 0)}
            </div>
            <div className="text-[11px] font-mono text-muted-foreground">
              Sum of (qty × unit increase)
            </div>
          </div>
          <div className="h-9 w-9 rounded-xl bg-rose-500/12 text-rose-500 flex items-center justify-center shrink-0">
            <Flame className="h-4 w-4" />
          </div>
        </Card>
      </div>

      {/* Lightweight Native SVG Monthly Trend Chart */}
      {monthlySeries.length > 0 && (
        <Card className="p-4 sm:p-5 rounded-2xl border-border/80 bg-card space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-primary" />
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Monthly Purchases vs Sales
              </h3>
            </div>
            <div className="flex items-center gap-4 text-[11px] font-mono text-muted-foreground">
              {hoveredPoint ? (
                <div className="flex items-center gap-3 text-foreground bg-muted/60 px-2.5 py-1 rounded-lg">
                  <span className="font-bold">{formatMonthLabel(hoveredPoint.month)}</span>
                  <span className="text-primary font-semibold">
                    Purchases: {formatMoney(hoveredPoint.purchases)} ({hoveredPoint.purchaseCount})
                  </span>
                  <span className="text-emerald-500 font-semibold">
                    Sales: {formatMoney(hoveredPoint.sales)} ({hoveredPoint.salesCount})
                  </span>
                </div>
              ) : (
                <>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-primary" />
                    Purchases
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-xs bg-emerald-500" />
                    Sales
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox={`0 0 ${Math.max(880, monthlySeries.length * 92)} 170`}
              className="w-full h-40 min-w-[520px] select-none"
            >
              {/* Subtle horizontal reference gridlines */}
              {[0.25, 0.5, 0.75, 1].map((frac) => {
                const svgW = Math.max(880, monthlySeries.length * 92);
                const y = 136 - frac * 116;
                return (
                  <g key={frac}>
                    <line
                      x1="44"
                      x2={svgW - 12}
                      y1={y}
                      y2={y}
                      stroke="currentColor"
                      className="text-border/50"
                      strokeDasharray="3 3"
                      strokeWidth="1"
                    />
                    <text
                      x="38"
                      y={y + 3}
                      textAnchor="end"
                      className="fill-muted-foreground text-[9px] font-mono"
                    >
                      {formatCompact(maxBarValue * frac)}
                    </text>
                  </g>
                );
              })}

              {monthlySeries.map((pt, idx) => {
                const svgW = Math.max(880, monthlySeries.length * 92);
                const totalW = svgW - 58;
                const slotW = totalW / monthlySeries.length;
                const cx = 48 + idx * slotW + slotW / 2;
                const barW = Math.min(22, Math.max(11, slotW * 0.24));
                const pH = Math.max(pt.purchases > 0 ? 3 : 0, (pt.purchases / maxBarValue) * 116);
                const sH = Math.max(pt.sales > 0 ? 3 : 0, (pt.sales / maxBarValue) * 116);
                const isHover = hoveredMonth === pt.month;

                return (
                  <g
                    key={pt.month}
                    onMouseEnter={() => setHoveredMonth(pt.month)}
                    onMouseLeave={() => setHoveredMonth(null)}
                    className="cursor-pointer"
                  >
                    <rect
                      x={cx - slotW / 2 + 2}
                      y={12}
                      width={slotW - 4}
                      height={146}
                      rx="8"
                      className={isHover ? 'fill-muted/35' : 'fill-transparent'}
                    />
                    {/* Purchases bar */}
                    <rect
                      x={cx - barW - 2}
                      y={136 - pH}
                      width={barW}
                      height={pH}
                      rx="4"
                      className="fill-primary transition-opacity"
                      opacity={hoveredMonth && !isHover ? 0.45 : 0.92}
                    />
                    {/* Sales bar */}
                    <rect
                      x={cx + 2}
                      y={136 - sH}
                      width={barW}
                      height={sH}
                      rx="4"
                      className="fill-emerald-500 transition-opacity"
                      opacity={hoveredMonth && !isHover ? 0.45 : 0.92}
                    />
                    <text
                      x={cx}
                      y={154}
                      textAnchor="middle"
                      className={`text-[10px] font-mono ${isHover ? 'fill-foreground font-bold' : 'fill-muted-foreground'}`}
                    >
                      {formatMonthLabel(pt.month)}
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </Card>
      )}

      {/* Detailed Breakdown Card */}
      <Card className="overflow-hidden border-border/80 bg-card shadow-xs rounded-2xl">
        <div className="p-3 sm:p-4 border-b border-border/70 flex flex-wrap items-center justify-between gap-3 bg-muted/25">
          <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as ReportTab)}>
            <TabsList className="bg-muted/60 p-1 rounded-xl">
              <TabsTrigger value="hikes" className="gap-1.5 text-xs">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-500" />
                <span>Price-Hike Alerts</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {filteredHikes.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="suppliers" className="gap-1.5 text-xs">
                <Building2 className="h-3.5 w-3.5 text-primary" />
                <span>Top Suppliers</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {filteredSuppliers.length}
                </Badge>
              </TabsTrigger>
              <TabsTrigger value="customers" className="gap-1.5 text-xs">
                <Store className="h-3.5 w-3.5 text-emerald-500" />
                <span>Top Branches</span>
                <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-mono">
                  {filteredCustomers.length}
                </Badge>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          {activeTab === 'hikes' && (
            <div className="inline-flex items-center gap-1 bg-background/70 border border-border/70 p-1 rounded-xl text-[11px]">
              <span className="px-2 text-muted-foreground font-medium">Threshold:</span>
              {[3, 5, 10, 15].map((pct) => (
                <button
                  key={pct}
                  type="button"
                  onClick={() => setMinChangePct(pct)}
                  className={`px-2 py-1 rounded-lg font-mono font-semibold cursor-pointer transition-colors ${
                    minChangePct === pct
                      ? 'bg-amber-500/18 text-amber-600 dark:text-amber-300 border border-amber-500/30'
                      : 'text-muted-foreground hover:text-foreground border border-transparent'
                  }`}
                >
                  ≥+{pct}%
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          {activeTab === 'hikes' ? (
            <Table>
              <TableHeader className="bg-muted/20">
                <TableRow className="border-b border-border">
                  <TableHead className="font-semibold text-xs whitespace-nowrap">Barcode / SKU</TableHead>
                  <TableHead className="font-semibold text-xs">Product</TableHead>
                  <TableHead className="font-semibold text-xs">Supplier</TableHead>
                  <TableHead className="font-semibold text-xs whitespace-nowrap">Invoice</TableHead>
                  <TableHead className="font-semibold text-xs text-right pr-4 whitespace-nowrap">Baseline</TableHead>
                  <TableHead className="font-semibold text-xs text-right pr-4 whitespace-nowrap">New Price</TableHead>
                  <TableHead className="font-semibold text-xs text-right pr-4 whitespace-nowrap">Change</TableHead>
                  <TableHead className="font-semibold text-xs text-right pr-4 whitespace-nowrap">Total Impact</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border">
                {filteredHikes.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-14 text-center text-xs text-muted-foreground">
                      {loading
                        ? 'Analyzing purchase archive...'
                        : `No SKU price increases ≥ +${minChangePct}% found for this period.`}
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredHikes.map((h) => (
                    <TableRow
                      key={`${h.barcode}-${h.invoiceId}`}
                      className="border-b border-border/50 even:bg-foreground/[0.014] hover:bg-muted/50"
                    >
                      <TableCell className="font-mono text-xs font-semibold text-foreground whitespace-nowrap">
                        {h.barcode}
                      </TableCell>
                      <TableCell className="text-xs font-medium text-foreground max-w-[185px] truncate" dir="auto" title={h.productName}>
                        {h.productName || '—'}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground max-w-[130px] truncate" dir="auto" title={h.supplierName}>
                        {h.supplierName}
                      </TableCell>
                      <TableCell className="whitespace-nowrap">
                        <div className="flex flex-col text-[11px] font-mono leading-tight">
                          {onSelectInvoice ? (
                            <button
                              type="button"
                              onClick={() => onSelectInvoice(h.invoiceId)}
                              className="inline-flex items-center gap-1 text-primary hover:underline font-semibold cursor-pointer w-fit"
                              title={`Open invoice #${h.invoiceId}`}
                            >
                              <span>#{h.invoiceId}</span>
                              <ExternalLink className="h-2.5 w-2.5" />
                            </button>
                          ) : (
                            <span>#{h.invoiceId}</span>
                          )}
                          <span className="text-[10px] text-muted-foreground/75">{h.invoiceDate}</span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-4 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-xs text-muted-foreground">
                          {formatMoney(h.baselinePrice)}
                        </div>
                        <div className="text-[9px] uppercase tracking-wider text-muted-foreground/70">
                          {h.baselineSource === 'prev_invoice' ? 'Prev Bill' : 'Master Cost'}
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-4 font-mono tabular-nums text-xs font-semibold text-foreground whitespace-nowrap">
                        {formatMoney(h.newPrice)}
                      </TableCell>
                      <TableCell className="text-right pr-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center px-1.5 py-0.5 rounded-md text-[10px] font-mono font-semibold border ${
                            h.deltaPct >= 15
                              ? 'bg-rose-500/15 text-rose-500 dark:text-rose-400 border-rose-500/30'
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-300 border-amber-500/30'
                          }`}
                        >
                          ▲ +{h.deltaPct.toFixed(1)}%
                        </span>
                      </TableCell>
                      <TableCell className="text-right pr-4 whitespace-nowrap">
                        <div className="font-mono tabular-nums text-xs font-bold text-rose-500 dark:text-rose-400">
                          +{formatMoney(h.totalImpact)}
                        </div>
                        <div className="text-[10px] font-mono text-muted-foreground">
                          Qty {h.quantity}
                        </div>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          ) : (
            <Table>
              <TableHeader className="bg-muted/20">
                <TableRow className="border-b border-border">
                  <TableHead className="w-12 font-semibold text-xs">#</TableHead>
                  <TableHead className="w-20 font-semibold text-xs">Code</TableHead>
                  <TableHead className="font-semibold text-xs">
                    {activeTab === 'suppliers' ? 'Supplier Name' : 'Branch / Customer Name'}
                  </TableHead>
                  <TableHead className="w-24 font-semibold text-xs text-right pr-4">Invoices</TableHead>
                  <TableHead className="w-24 font-semibold text-xs text-right pr-4">Line Items</TableHead>
                  <TableHead className="w-44 font-semibold text-xs">Share</TableHead>
                  <TableHead className="w-36 font-semibold text-xs text-right pr-4">Total Volume</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="divide-y divide-border">
                {(activeTab === 'suppliers' ? filteredSuppliers : filteredCustomers).length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="py-14 text-center text-xs text-muted-foreground">
                      No matching partners found for this period.
                    </TableCell>
                  </TableRow>
                ) : (
                  (activeTab === 'suppliers' ? filteredSuppliers : filteredCustomers).map((row, idx) => (
                    <TableRow
                      key={`${row.code}-${row.name}`}
                      className="border-b border-border/50 even:bg-foreground/[0.014] hover:bg-muted/50"
                    >
                      <TableCell className="font-mono text-xs text-muted-foreground">
                        {String(idx + 1).padStart(2, '0')}
                      </TableCell>
                      <TableCell>
                        <span className="font-mono text-[11px] font-semibold text-muted-foreground bg-muted/70 px-1.5 py-0.5 rounded-md">
                          {row.code}
                        </span>
                      </TableCell>
                      <TableCell className="text-xs font-semibold text-foreground" dir="auto">
                        {row.name}
                      </TableCell>
                      <TableCell className="text-right pr-4 font-mono tabular-nums text-xs text-muted-foreground">
                        {row.invoiceCount}
                      </TableCell>
                      <TableCell className="text-right pr-4 font-mono tabular-nums text-xs text-muted-foreground">
                        {row.itemCount.toLocaleString()}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
                            <div
                              style={{ width: `${Math.min(100, Math.max(2, row.sharePct))}%` }}
                              className={`h-full rounded-full ${
                                activeTab === 'suppliers' ? 'bg-primary' : 'bg-emerald-500'
                              }`}
                            />
                          </div>
                          <span className="text-[11px] font-mono tabular-nums text-muted-foreground w-10 text-right">
                            {row.sharePct.toFixed(1)}%
                          </span>
                        </div>
                      </TableCell>
                      <TableCell className="text-right pr-4 font-mono tabular-nums text-xs font-bold text-foreground">
                        {formatMoney(row.totalAmount)}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          )}
        </div>
      </Card>
    </div>
  );
});
ReportsPage.displayName = 'ReportsPage';
export default ReportsPage;
