import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { HelpCenterView } from '@/core/help/HelpCenterView';

const navigate = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom');
  return { ...actual, useNavigate: () => navigate };
});

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({
    t: (key: string) => {
      const dict: Record<string, string> = {
        'sidebar.help.label': 'Centro de ayuda',
        'help.title': 'Centro de ayuda',
        'help.subtitle': 'Respuestas rápidas',
        'help.quickLinks.title': 'Accesos rápidos',
        'help.quickLinks.profile.title': 'Perfil',
        'help.quickLinks.profile.description': 'Ir a perfil',
        'help.quickLinks.settings.title': 'Configuración',
        'help.quickLinks.settings.description': 'Ir a configuración',
        'help.quickLinks.pos.title': 'Atajos del POS',
        'help.quickLinks.pos.description': 'Ir al POS',
        'help.shortcuts.title': 'Atajos del POS',
        'help.shortcuts.description': 'Teclas comunes',
        'help.shortcuts.search': 'Buscar productos',
        'help.shortcuts.customer': 'Seleccionar cliente',
        'help.shortcuts.pay': 'Cobrar',
        'help.shortcuts.help': 'Ver atajos',
        'help.faq.title': 'Preguntas frecuentes',
        'help.faq.items.0.q': '¿Cómo cambio mi contraseña?',
        'help.faq.items.0.a': 'Desde seguridad.',
        'help.faq.items.1.q': '¿Dónde cambio la configuración de la empresa?',
        'help.faq.items.1.a': 'Desde configuración.',
        'help.faq.items.2.q': '¿Por qué no veo un módulo?',
        'help.faq.items.2.a': 'Revisa permisos.',
        'help.faq.items.3.q': '¿Cómo obtengo ayuda en el POS?',
        'help.faq.items.3.a': 'Presiona ?.',
        'help.contact.title': '¿Necesitas más ayuda?',
        'help.contact.description': 'Contacta soporte.',
        'help.contact.email': 'support@atrioerp.com',
        'help.contact.action': 'Escribir a soporte',
      };
      return dict[key] ?? key;
    },
  }),
}));

function renderView() {
  return render(
    <MemoryRouter>
      <HelpCenterView />
    </MemoryRouter>,
  );
}

describe('HelpCenterView', () => {
  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('renders quick links, shortcuts, faq and support contact', () => {
    renderView();

    expect(screen.getByRole('heading', { name: 'Centro de ayuda' })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Perfil/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Configuración/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Atajos del POS/ })).toBeTruthy();
    expect(screen.getByText('Buscar productos')).toBeTruthy();
    expect(screen.getByText('¿Cómo cambio mi contraseña?')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Escribir a soporte/ }).getAttribute('href')).toBe(
      'mailto:support@atrioerp.com',
    );
  });

  it('navigates from quick links', () => {
    renderView();

    fireEvent.click(screen.getByRole('button', { name: /Perfil/ }));
    fireEvent.click(screen.getByRole('button', { name: /Configuración/ }));
    fireEvent.click(screen.getByRole('button', { name: /Atajos del POS/ }));

    expect(navigate).toHaveBeenCalledWith('/profile');
    expect(navigate).toHaveBeenCalledWith('/settings');
    expect(navigate).toHaveBeenCalledWith('/pos');
  });
});
