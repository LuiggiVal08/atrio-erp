import type { ReactNode } from 'react';

interface Props {
  searchPanel: ReactNode;
  cartPanel: ReactNode;
  customerPanel: ReactNode;
  totalsPanel: ReactNode;
  paymentBar: ReactNode;
}

export function PosLayout({
  searchPanel,
  cartPanel,
  customerPanel,
  totalsPanel,
  paymentBar,
}: Props) {
  return (
    <div className="flex h-full min-h-0 flex-col bg-canvas">
      <div className="flex min-h-0 flex-1 gap-4 overflow-hidden p-4">
        <section className="flex min-h-0 w-3/5 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          {searchPanel}
        </section>
        <aside className="flex min-h-0 w-2/5 flex-col overflow-hidden rounded-xl border border-border bg-surface shadow-sm">
          <div className="shrink-0 border-b border-border px-4 py-3">{customerPanel}</div>
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">{cartPanel}</div>
          {totalsPanel}
          {paymentBar}
        </aside>
      </div>
    </div>
  );
}
