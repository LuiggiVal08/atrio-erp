import type { CommercialMapResponse } from '../types';

interface Props {
  summary?: CommercialMapResponse['summary'];
  isLoading?: boolean;
}

const numberFormatter = new Intl.NumberFormat('es-VE');
const moneyFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

function formatNumber(value: number): string {
  return numberFormatter.format(value);
}

function formatMoney(value: number): string {
  return moneyFormatter.format(value);
}

function Card({
  label,
  value,
  hint,
  loading,
}: {
  label: string;
  value: string;
  hint: string;
  loading?: boolean;
}) {
  return (
    <div className="rounded-xl border border-border bg-surface px-4 py-4 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-text-muted">{label}</p>
      <div className="mt-2 text-2xl font-semibold text-text-primary">
        {loading ? (
          <span className="inline-block h-7 w-20 animate-pulse rounded bg-surface-secondary" />
        ) : (
          value
        )}
      </div>
      <p className="mt-1 text-xs text-text-secondary">{loading ? 'Cargando…' : hint}</p>
    </div>
  );
}

export function MapKpiCards({ summary, isLoading }: Props) {
  const top = summary?.topSalesFlow;
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      <Card
        label="Sucursales"
        value={formatNumber(summary?.branchesCount ?? 0)}
        hint={
          summary?.branchesCount
            ? 'Sucursales activas geolocalizadas'
            : 'Sin sucursales geolocalizadas'
        }
        loading={isLoading}
      />
      <Card
        label="Proveedores"
        value={formatNumber(summary?.vendorsCount ?? 0)}
        hint={
          summary?.vendorsCount
            ? `${formatNumber(summary.vendorsCount)} activos en el mapa`
            : 'Sin proveedores geolocalizados'
        }
        loading={isLoading}
      />
      <Card
        label="Clientes Geolocalizados"
        value={formatNumber(summary?.clientsGeoCount ?? 0)}
        hint={
          summary
            ? summary.clientsWithoutLocation > 0
              ? `${formatNumber(summary.clientsWithoutLocation)} sin ubicación`
              : 'Con ubicación registrada'
            : 'Concentración de clientes'
        }
        loading={isLoading}
      />
      <Card
        label="Mayor Flujo de Ventas"
        value={top ? top.zoneLabel : 'Sin datos'}
        hint={
          top
            ? `${top.percent.toFixed(1)}% · ${formatMoney(top.value)}`
            : 'Sin ventas geolocalizadas en el período'
        }
        loading={isLoading}
      />
    </div>
  );
}
