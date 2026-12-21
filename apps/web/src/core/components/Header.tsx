import { Bell, ChevronDown, CircleHelp, LogOut, Settings, User, UserCircle } from 'lucide-react';
import { useState, useEffect } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';

import { useAuthStore } from '@/core/auth/store';
import { useNotifications } from '@/core/hooks/useNotifications';
import { useSidebarStore } from '@/core/store/sidebar-store';
import { useTranslation } from '@/shared/hooks/useTranslation';
import api from '@/shared/lib/api/client';
import { Avatar } from '@/shared/ui/Avatar';
import { BrandLockup } from '@/shared/ui/BrandLockup';

import { NotificationsPopover } from './NotificationsPopover';
import { SearchModal } from './SearchModal';
import { ThemeSwitcher } from './ThemeSwitcher';

export function Header() {
  const { modules, setActiveModule } = useSidebarStore();

  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, tenants, logout } = useAuthStore();
  const activeTenant = tenants.find((tenant) => tenant.id === user?.tenantId);
  const profileSubtitle = activeTenant?.legalName || user?.email || '';
  const [searchOpen, setSearchOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const { data: notificationsData } = useNotifications({ limit: 50 });
  const primaryModuleIds = [
    'reports',
    'pos',
    'purchasing',
    'inventory',
    'clients',
    'rbac',
    'users',
  ];
  const headerModules = modules
    .filter((mod) => primaryModuleIds.includes(mod.id))
    .sort((a, b) => primaryModuleIds.indexOf(a.id) - primaryModuleIds.indexOf(b.id));
  const currentModule = headerModules
    .filter(
      (mod) => location.pathname === mod.route || location.pathname.startsWith(`${mod.route}/`),
    )
    .sort((a, b) => b.route.length - a.route.length)[0];

  const handleLogout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {}
    logout();
    setProfileOpen(false);
  };

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === '/' && !searchOpen) {
        const isInput =
          (e.target as HTMLElement)?.tagName === 'INPUT' ||
          (e.target as HTMLElement)?.tagName === 'TEXTAREA';
        if (!isInput) {
          e.preventDefault();
          setSearchOpen(true);
        }
      }
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [searchOpen]);

  useEffect(() => {
    const openSearch = () => setSearchOpen(true);
    window.addEventListener('atrio:open-search', openSearch);
    return () => window.removeEventListener('atrio:open-search', openSearch);
  }, []);

  return (
    <>
      <div className="col-start-1 row-start-1 z-40 flex h-14 min-w-0 items-center justify-start self-start overflow-visible pl-1">
        <BrandLockup className="origin-left scale-[1.05]" />
      </div>
      <header className="col-start-2 row-start-1 z-40 flex h-14 min-w-0 justify-center">
        <nav className="flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-[28px] border border-border/70 bg-overlay/85 px-2 shadow-[0_12px_40px_rgba(0,0,0,0.14)] backdrop-blur-xl">
          {headerModules.map((mod) => {
            const Icon = mod.icon;
            const isActive =
              currentModule?.id === mod.id || location.pathname.startsWith(mod.route);
            return (
              <NavLink
                key={mod.id}
                to={mod.route}
                onClick={() => setActiveModule(mod.id)}
                className={`flex h-10 shrink-0 items-center gap-2 rounded-[14px] border px-3 text-xs font-medium transition-colors ${
                  isActive
                    ? 'border-accent bg-surface-active text-text-primary shadow-sm'
                    : 'border-transparent text-text-secondary hover:bg-surface-hover hover:text-text-primary'
                }`}
              >
                <Icon size={14} />
                <span className="hidden xl:inline">
                  {mod.label.startsWith('sidebar.') ? t(mod.label) : mod.label}
                </span>
              </NavLink>
            );
          })}
        </nav>
      </header>

      <div className="col-start-3 row-start-1 z-40 flex h-14 items-center justify-end gap-2 pr-2">
        <div className="relative">
          <button
            onClick={() => {
              setNotificationsOpen((open) => !open);
              setProfileOpen(false);
            }}
            className="relative flex h-11 w-11 items-center justify-center rounded-full border border-border/80 bg-overlay/85 text-text-secondary shadow-[0_12px_40px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-colors hover:bg-surface-hover hover:text-text-primary"
            aria-label="Notifications"
            aria-haspopup="dialog"
            aria-expanded={notificationsOpen}
          >
            <Bell size={17} />
            {(notificationsData?.unread ?? 0) > 0 && (
              <span
                data-testid="header-notifications-badge"
                className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-warning px-1 text-[10px] font-bold text-on-warning"
              >
                {notificationsData?.unread}
              </span>
            )}
          </button>
          {notificationsOpen && (
            <NotificationsPopover onClose={() => setNotificationsOpen(false)} />
          )}
        </div>
        <ThemeSwitcher compact />
        <div className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((open) => !open);
              setNotificationsOpen(false);
            }}
            className="flex h-11 items-center gap-2.5 rounded-full border border-border/80 bg-overlay/85 pl-1.5 pr-3 text-text-primary shadow-[0_12px_40px_rgba(0,0,0,0.14)] backdrop-blur-xl transition-colors hover:bg-surface-hover"
            aria-label="Profile menu"
            aria-haspopup="menu"
            aria-expanded={profileOpen}
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border-light bg-surface-active">
              {user ? (
                <Avatar
                  name={user.name || user.email}
                  imageUrl={user.imageUrl}
                  size={32}
                  alt={user.name}
                />
              ) : (
                <User size={16} className="text-text-primary" />
              )}
            </span>
            <span className="hidden min-w-0 max-w-[136px] flex-col items-start text-left sm:flex">
              <span className="w-full truncate text-xs font-semibold leading-tight text-text-primary">
                {user?.name ?? 'Usuario'}
              </span>
              {profileSubtitle && (
                <span className="w-full truncate text-[10px] leading-tight text-text-secondary">
                  {profileSubtitle}
                </span>
              )}
            </span>
            <ChevronDown
              size={14}
              aria-hidden="true"
              className={`shrink-0 text-text-secondary transition-transform duration-150 ${profileOpen ? 'rotate-180' : ''}`}
            />
          </button>
          {profileOpen && (
            <>
              <button
                type="button"
                aria-label="Cerrar menú"
                className="fixed inset-0 z-40 cursor-default"
                onClick={() => setProfileOpen(false)}
              />
              <div
                role="menu"
                className="absolute right-0 top-full z-50 mt-2 w-60 overflow-hidden rounded-2xl border border-border/80 bg-overlay/95 p-1.5 shadow-2xl backdrop-blur-xl"
              >
                <div className="mb-1 flex items-center gap-3 rounded-xl border border-border/60 bg-surface/60 px-3 py-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-accent-alpha">
                    {user ? (
                      <Avatar
                        name={user.name || user.email}
                        imageUrl={user.imageUrl}
                        size={36}
                        alt={user.name}
                      />
                    ) : (
                      <User size={16} className="text-accent" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-text-primary">
                      {user?.name ?? 'User'}
                    </p>
                    <p className="truncate text-xs text-text-muted">{user?.email ?? ''}</p>
                  </div>
                </div>
                <button
                  role="menuitem"
                  onClick={() => {
                    navigate('/profile');
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                >
                  <UserCircle size={16} />
                  {t('sidebar.profile.label')}
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    navigate('/settings');
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                >
                  <Settings size={16} />
                  {t('sidebar.settings.label')}
                </button>
                <button
                  role="menuitem"
                  onClick={() => {
                    navigate('/help');
                    setProfileOpen(false);
                  }}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-surface-hover hover:text-text-primary"
                >
                  <CircleHelp size={16} />
                  {t('sidebar.help.label')}
                </button>
                <div className="my-1 h-px bg-border/70" aria-hidden="true" />
                <button
                  role="menuitem"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-3 rounded-xl px-3 py-2 text-sm text-text-secondary transition-colors hover:bg-error/10 hover:text-error"
                >
                  <LogOut size={16} />
                  {t('auth.logout')}
                </button>
              </div>
            </>
          )}
        </div>
      </div>
      <SearchModal isOpen={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}
