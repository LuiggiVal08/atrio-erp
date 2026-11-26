import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { RotateCcw } from 'lucide-react';
import { usePosStore } from '../store/pos-store';

interface Props {
  onHelp: () => void;
}

export function PosHeader({ onHelp }: Props) {
  const session = usePosStore((s) => s.session);
  const navigate = useNavigate();
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || navigator.onLine,
  );

  useEffect(() => {
    const handleOnline = () => setOnline(true);
    const handleOffline = () => setOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  if (!session) return null;

  return (
    <div
      role="region"
      aria-label="Barra superior"
      className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4"
    >
      <div className="flex items-center gap-3">
        <div className="flex flex-col leading-tight">
          <span className="text-[10px] font-medium uppercase tracking-wider text-text-muted">
            Caja
          </span>
          <span className="text-sm font-semibold text-text-primary">
            {session.cashRegisterName}
          </span>
          <span className="text-xs text-text-secondary">{session.userName}</span>
        </div>
        <span className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success">
          Sesión abierta
        </span>
        {!online && (
          <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
            Sin conexión
          </span>
        )}
        {session.trainingMode && (
          <span className="rounded-full bg-warning/15 px-2 py-0.5 text-xs font-medium text-warning">
            ENTRENAMIENTO
          </span>
        )}
      </div>

      <div className="flex items-center gap-4">
        <button
          type="button"
          onClick={onHelp}
          aria-label="Ver atajos de teclado"
          title="Atajos de teclado (?)"
          className="rounded border border-border-light px-2 py-1 font-mono text-xs text-text-muted hover:bg-surface-hover hover:text-text-secondary"
        >
          ?
        </button>
        <span className="text-sm tabular-nums text-text-muted">
          {new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' })}
        </span>
        <button
          onClick={() => navigate('/pos/returns')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border-light px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Devoluciones
        </button>
        <button
          onClick={() => navigate('/cash')}
          className="rounded-lg border border-border-light px-3 py-1.5 text-xs font-medium text-text-secondary hover:bg-surface-hover"
        >
          Arqueo y cierre
        </button>
      </div>
    </div>
  );
}
