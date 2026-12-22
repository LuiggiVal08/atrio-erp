import type { CommercialMapMetric, CommercialMapPeriod, MapLayersState } from '../types';

interface Props {
  layers: MapLayersState;
  metric: CommercialMapMetric;
  period: CommercialMapPeriod;
  onLayersChange: (next: MapLayersState) => void;
  onMetricChange: (metric: CommercialMapMetric) => void;
  onPeriodChange: (period: CommercialMapPeriod) => void;
}

const LAYER_LABELS: Array<{ key: keyof MapLayersState; label: string }> = [
  { key: 'branches', label: 'Sucursales' },
  { key: 'vendors', label: 'Proveedores' },
  { key: 'clients', label: 'Clientes' },
  { key: 'heatmap', label: 'Mapa de Calor / Flujo de Compras' },
];

export function MapControls({
  layers,
  metric,
  period,
  onLayersChange,
  onMetricChange,
  onPeriodChange,
}: Props) {
  const toggle = (key: keyof MapLayersState) => {
    onLayersChange({ ...layers, [key]: !layers[key] });
  };

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface px-4 py-3 lg:flex-row lg:items-center lg:justify-between">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-xs font-medium uppercase tracking-wide text-text-muted">Capas</span>
        {LAYER_LABELS.map(({ key, label }) => (
          <label
            key={key}
            className="inline-flex cursor-pointer items-center gap-2 text-sm text-text-secondary"
          >
            <input
              type="checkbox"
              checked={layers[key]}
              onChange={() => toggle(key)}
              className="h-4 w-4 rounded border-border accent-emerald-600"
            />
            <span>{label}</span>
          </label>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-2 text-sm text-text-secondary">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">
            Ver por
          </span>
          <select
            value={metric}
            onChange={(e) => onMetricChange(e.target.value as CommercialMapMetric)}
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-text-primary"
          >
            <option value="revenue">Volumen de Ventas ($)</option>
            <option value="orders">Cantidad de Órdenes</option>
          </select>
        </label>

        <label className="flex items-center gap-2 text-sm text-text-secondary">
          <span className="text-xs font-medium uppercase tracking-wide text-text-muted">
            Período
          </span>
          <select
            value={period}
            onChange={(e) => onPeriodChange(e.target.value as CommercialMapPeriod)}
            className="rounded-md border border-border bg-surface px-2 py-1.5 text-sm text-text-primary"
          >
            <option value="30d">Últimos 30 días</option>
            <option value="90d">Últimos 90 días</option>
            <option value="365d">Últimos 12 meses</option>
          </select>
        </label>
      </div>
    </div>
  );
}
