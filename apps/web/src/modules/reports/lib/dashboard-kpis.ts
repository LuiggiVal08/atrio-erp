import {
  ArrowDownLeft,
  ArrowUpRight,
  Clock,
  DollarSign,
  Package,
  PackageX,
  Receipt,
  Scale,
  ShoppingBag,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';

export type KpiColor = 'accent' | 'success' | 'warning' | 'error' | 'secondary' | 'neutral';

export type KpiId =
  | 'monthSales'
  | 'ticketAverage'
  | 'todayOrderCount'
  | 'lowStockProducts'
  | 'todaySales'
  | 'activeClients'
  | 'pendingOrders'
  | 'todayCashMovements'
  | 'outOfStockProducts'
  | 'periodIncome'
  | 'periodExpenses'
  | 'periodBalance';

export interface DashboardKpiSummary {
  todaySales: number;
  monthSales: number;
  monthSalesPrev: number;
  salesChange: number;
  activeClients: number;
  lowStockProducts: number;
  todayCashMovements: number;
  pendingOrders: number;
  ticketAverage: number;
  todayOrderCount: number;
  outOfStockProducts: number;
}

export interface DashboardKpiFinancial {
  income: number;
  expenses: number;
  balance: number;
}

export interface KpiDefinition {
  id: KpiId;
  labelKey: string;
  icon: LucideIcon;
  color: KpiColor;
  format: 'currency' | 'number';
  featured?: boolean;
  to?: string;
  value: (summary?: DashboardKpiSummary, financial?: DashboardKpiFinancial) => number;
  change?: (summary?: DashboardKpiSummary) => number | undefined;
  comparison?: (summary?: DashboardKpiSummary) => { labelKey: string; amount: number } | undefined;
}

export const MAX_DASHBOARD_KPIS = 4;

export const DEFAULT_DASHBOARD_KPIS: KpiId[] = [
  'monthSales',
  'ticketAverage',
  'todayOrderCount',
  'lowStockProducts',
];

export const KPI_CATALOG: KpiDefinition[] = [
  {
    id: 'monthSales',
    labelKey: 'reports.dashboard.monthSales',
    icon: DollarSign,
    color: 'secondary',
    format: 'currency',
    featured: true,
    to: '/pos/orders?preset=thisMonth&status=paid',
    value: (summary) => summary?.monthSales ?? 0,
    change: (summary) => summary?.salesChange,
    comparison: (summary) => ({
      labelKey: 'reports.dashboard.vsPreviousMonth',
      amount: summary?.monthSalesPrev ?? 0,
    }),
  },
  {
    id: 'ticketAverage',
    labelKey: 'reports.dashboard.ticketAverage',
    icon: Receipt,
    color: 'neutral',
    format: 'currency',
    to: '/pos/orders?preset=thisMonth&status=paid',
    value: (summary) => summary?.ticketAverage ?? 0,
  },
  {
    id: 'todayOrderCount',
    labelKey: 'reports.dashboard.todayOrders',
    icon: ShoppingBag,
    color: 'neutral',
    format: 'number',
    to: '/pos/orders?preset=today',
    value: (summary) => summary?.todayOrderCount ?? 0,
  },
  {
    id: 'lowStockProducts',
    labelKey: 'reports.dashboard.lowStockCount',
    icon: Package,
    color: 'warning',
    format: 'number',
    to: '/inventory/reorder-points?focus=low-stock',
    value: (summary) => summary?.lowStockProducts ?? 0,
  },
  {
    id: 'todaySales',
    labelKey: 'reports.dashboard.todaySales',
    icon: TrendingUp,
    color: 'accent',
    format: 'currency',
    to: '/pos/orders?preset=today&status=paid',
    value: (summary) => summary?.todaySales ?? 0,
  },
  {
    id: 'activeClients',
    labelKey: 'reports.dashboard.activeClients',
    icon: Users,
    color: 'accent',
    format: 'number',
    to: '/clients',
    value: (summary) => summary?.activeClients ?? 0,
  },
  {
    id: 'pendingOrders',
    labelKey: 'reports.dashboard.pendingOrders',
    icon: Clock,
    color: 'warning',
    format: 'number',
    value: (summary) => summary?.pendingOrders ?? 0,
  },
  {
    id: 'todayCashMovements',
    labelKey: 'reports.dashboard.cashMovements',
    icon: Wallet,
    color: 'success',
    format: 'number',
    to: '/cash/registers',
    value: (summary) => summary?.todayCashMovements ?? 0,
  },
  {
    id: 'outOfStockProducts',
    labelKey: 'reports.dashboard.outOfStock',
    icon: PackageX,
    color: 'error',
    format: 'number',
    to: '/inventory/reorder-points?focus=low-stock',
    value: (summary) => summary?.outOfStockProducts ?? 0,
  },
  {
    id: 'periodIncome',
    labelKey: 'reports.dashboard.financialIncome',
    icon: ArrowDownLeft,
    color: 'success',
    format: 'currency',
    value: (_summary, financial) => financial?.income ?? 0,
  },
  {
    id: 'periodExpenses',
    labelKey: 'reports.dashboard.financialExpenses',
    icon: ArrowUpRight,
    color: 'error',
    format: 'currency',
    value: (_summary, financial) => financial?.expenses ?? 0,
  },
  {
    id: 'periodBalance',
    labelKey: 'reports.dashboard.financialBalance',
    icon: Scale,
    color: 'accent',
    format: 'currency',
    value: (_summary, financial) => financial?.balance ?? 0,
  },
];

export const KPI_CATALOG_BY_ID = Object.fromEntries(
  KPI_CATALOG.map((kpi) => [kpi.id, kpi]),
) as Record<KpiId, KpiDefinition>;

export function normalizeDashboardKpis(kpis: KpiId[]): KpiId[] {
  const seen = new Set<KpiId>();
  const next: KpiId[] = [];

  for (const id of kpis) {
    if (!KPI_CATALOG_BY_ID[id] || seen.has(id)) continue;
    seen.add(id);
    next.push(id);
    if (next.length >= MAX_DASHBOARD_KPIS) break;
  }

  return next;
}
