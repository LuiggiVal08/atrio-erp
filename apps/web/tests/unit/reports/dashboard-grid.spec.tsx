import { fireEvent, render, screen } from '@testing-library/react';
import { BarChart3 } from 'lucide-react';
import { describe, expect, it, vi } from 'vitest';

import { DashboardSectionShell } from '@/modules/reports/components/DashboardSectionShell';
import { KpiCard } from '@/modules/reports/components/KpiCard';

vi.mock('@/shared/hooks/useBaseCurrency', () => ({ useBaseCurrency: () => 'VES' }));

describe('DashboardSectionShell', () => {
  it('exposes a drag handle that matches the grid configuration', () => {
    render(
      <DashboardSectionShell
        id="kpis"
        title="KPIs"
        icon={<BarChart3 size={14} />}
        width={12}
        widthOptions={[
          { value: 12, label: 'Completo' },
          { value: 6, label: 'Medio' },
        ]}
        onWidthChange={vi.fn()}
        canMoveUp={false}
        canMoveDown={false}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      >
        <div>contenido</div>
      </DashboardSectionShell>,
    );

    expect(screen.getByRole('button', { name: 'Reordenar KPIs' }).className).toContain(
      'dashboard-drag-handle',
    );
  });

  it('selects an exact section width from an accessible dropdown', () => {
    const onWidthChange = vi.fn();
    render(
      <DashboardSectionShell
        id="trend"
        title="Tendencia"
        icon={<BarChart3 size={14} />}
        width={8}
        widthOptions={[
          { value: 12, label: 'Completo' },
          { value: 6, label: 'Medio' },
          { value: 4, label: 'Un tercio' },
          { value: 8, label: 'Dos tercios' },
        ]}
        onWidthChange={onWidthChange}
        canMoveUp
        canMoveDown={false}
        onMoveUp={vi.fn()}
        onMoveDown={vi.fn()}
      >
        <div>contenido</div>
      </DashboardSectionShell>,
    );

    fireEvent.change(screen.getByRole('combobox', { name: 'Ancho de Tendencia' }), {
      target: { value: '4' },
    });
    expect(onWidthChange).toHaveBeenCalledWith(4);
  });

  it('lets KPI cards stretch when they wrap next to another widget', () => {
    const { container } = render(
      <KpiCard title="Ventas" value="100" icon={BarChart3} className="h-full" />,
    );

    expect(container.firstElementChild?.className).toContain('h-full');
  });

  it('keeps KPI cards content-height when they have no companion', () => {
    const { container } = render(
      <KpiCard title="Ventas" value="100" icon={BarChart3} className="h-fit" />,
    );

    expect(container.firstElementChild?.className).toContain('h-fit');
    expect(container.firstElementChild?.className).toContain('min-h-36');
  });
});
