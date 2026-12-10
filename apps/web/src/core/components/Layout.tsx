import { Sidebar } from './Sidebar';
import { Header } from './Header';
import { StatusBar } from './StatusBar';
import { BackdropAtmosphere } from './BackdropAtmosphere';
interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  return (
    <div
      className="relative grid h-screen w-screen grid-cols-[65px_minmax(0,1fr)] overflow-hidden bg-canvas"
    >
      <BackdropAtmosphere />
      <Sidebar />
      <div className="relative z-10 grid min-w-0 grid-cols-[minmax(132px,auto)_minmax(0,1fr)_minmax(148px,auto)] grid-rows-[56px_minmax(0,1fr)_28px] gap-y-3 overflow-hidden py-3 pr-3">
        <Header />
        <main
          className="col-span-3 row-start-2 min-w-0 overflow-auto px-4"
        >
          <div className="screen-content h-full rounded-tl-xl">
            {children}
          </div>
        </main>
        <div className="col-span-3 row-start-3 min-w-0">
          <StatusBar />
        </div>
      </div>
    </div>
  );
}
