import { ChevronDown, User, X } from 'lucide-react';
import { forwardRef } from 'react';

import { customerDisplayName, useCustomerSearch, type CustomerHit } from '../hooks/usePosSearch';
import { usePosStore } from '../store/pos-store';

interface Props {
  variant?: 'compact' | 'field';
  className?: string;
}

export const CustomerPanel = forwardRef<HTMLInputElement, Props>(function CustomerPanel(
  { variant = 'compact', className = '' },
  ref,
) {
  const customer = usePosStore((s) => s.customer);
  const setCustomer = usePosStore((s) => s.setCustomer);
  const customerSearchOpen = usePosStore((s) => s.ui.customerSearchOpen);
  const customerSearchQuery = usePosStore((s) => s.ui.customerSearchQuery);
  const setCustomerSearchOpen = usePosStore((s) => s.setCustomerSearchOpen);
  const setCustomerSearchQuery = usePosStore((s) => s.setCustomerSearchQuery);

  const { data: results = [] } = useCustomerSearch(customerSearchQuery);

  const label = customer ? customerDisplayName(customer) : 'Sin cliente';

  const handleSelect = (c: CustomerHit) => {
    setCustomer(c);
    setCustomerSearchOpen(false);
    setCustomerSearchQuery('');
  };

  const handleClear = () => {
    setCustomer(null);
    setCustomerSearchOpen(false);
    setCustomerSearchQuery('');
  };

  const dropdownWidth = variant === 'field' ? 'w-full' : 'w-72';

  return (
    <section aria-label="Cliente" className={`relative ${className}`}>
      {variant === 'field' && (
        <span className="mb-1 block text-[11px] font-medium text-text-secondary">Cliente</span>
      )}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setCustomerSearchOpen(!customerSearchOpen)}
          aria-expanded={customerSearchOpen}
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-border-light bg-surface px-3 py-2 text-left transition-colors hover:border-accent focus:border-accent focus:outline-none"
        >
          <User className="h-4 w-4 shrink-0 text-text-muted" aria-hidden />
          <span
            className={`min-w-0 flex-1 truncate text-sm ${customer ? 'text-text-primary' : 'text-text-muted'}`}
          >
            {label}
          </span>
          <kbd className="shrink-0 rounded border border-border bg-surface-hover px-1.5 py-0.5 font-mono text-[10px] text-text-secondary">
            F4
          </kbd>
          <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" aria-hidden />
        </button>
        {customer && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Quitar cliente"
            className="shrink-0 rounded-lg border border-border-light bg-surface p-2 text-text-muted transition-colors hover:border-error hover:text-error focus:outline-none"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </div>

      {customerSearchOpen && (
        <div
          className={`absolute left-0 top-full z-20 mt-1 ${dropdownWidth} rounded-lg border border-border bg-surface shadow-lg`}
        >
          <div className="p-2">
            <input
              ref={ref}
              type="text"
              value={customerSearchQuery}
              onChange={(e) => setCustomerSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && results.length > 0) {
                  e.preventDefault();
                  handleSelect(results[0]);
                }
              }}
              placeholder="Buscar cliente (CI/DNI/RIF + nombre o solo nombre)..."
              className="w-full rounded border border-border-light px-2 py-1.5 text-sm outline-none focus:border-accent"
            />
          </div>
          <ul className="max-h-40 overflow-y-auto">
            <li>
              <button
                type="button"
                onClick={handleClear}
                className={`flex w-full px-3 py-2 text-sm hover:bg-accent-alpha ${
                  !customer ? 'font-medium text-accent' : 'text-text-secondary'
                }`}
              >
                {!customer && '✓ '}Sin cliente
              </button>
            </li>
            {results.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => handleSelect(c)}
                  className="flex w-full px-3 py-2 text-sm text-text-primary hover:bg-accent-alpha"
                >
                  <span className="block truncate">{customerDisplayName(c)}</span>
                  {(c.email || c.documentId) && (
                    <span className="block truncate text-xs text-text-muted">
                      {c.email || c.documentId}
                    </span>
                  )}
                </button>
              </li>
            ))}
            {customerSearchQuery.length >= 2 && results.length === 0 && (
              <li className="px-3 py-2 text-sm text-text-muted">Cliente no encontrado</li>
            )}
          </ul>
        </div>
      )}
    </section>
  );
});
