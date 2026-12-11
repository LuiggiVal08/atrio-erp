import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ProfileView } from '@/core/auth/ProfileView';
import { toastService } from '@/core/services/toast-service';
import api from '@/shared/lib/api/client';

const { setUser, user } = vi.hoisted(() => ({
  setUser: vi.fn(),
  user: {
    id: 'u1',
    email: 'ana@example.com',
    name: 'Ana',
    locale: 'es',
    phone: '123',
    imageUrl: null,
    enabledModules: [],
    tenantId: 't1',
  },
}));

vi.mock('@/core/auth/store', () => ({
  useAuthStore: Object.assign(() => ({ user, setUser }), {
    getState: () => ({ logout: vi.fn() }),
  }),
}));

vi.mock('@/shared/lib/api/client', () => ({
  default: {
    get: vi.fn(),
    patch: vi.fn(),
    put: vi.fn(),
    post: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock('@/core/services/toast-service', () => ({
  toastService: {
    success: vi.fn(),
    error: vi.fn(),
    loading: vi.fn(),
    promise: vi.fn(),
  },
}));

const mockedApi = vi.mocked(api, true);
const mockedToast = vi.mocked(toastService, true);

function renderView() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <ProfileView />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

async function waitForProfile() {
  await waitFor(() =>
    expect((screen.getByLabelText('Nombre') as HTMLInputElement).value).toBe('Ana'),
  );
}

async function openSecurityTab() {
  fireEvent.click(screen.getByRole('tab', { name: 'Seguridad' }));
  await screen.findByText('Cambiar contraseña');
}

async function unlockSecurity() {
  fireEvent.change(screen.getByLabelText('Contraseña actual (verificación)'), {
    target: { value: 'secret123' },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Verificar contraseña' }));
  await waitFor(() =>
    expect(mockedApi.post).toHaveBeenCalledWith('/users/me/verify-password', {
      password: 'secret123',
    }),
  );
  expect(await screen.findByText('Preguntas de seguridad')).toBeTruthy();
}

describe('ProfileView', () => {
  beforeEach(() => {
    mockedApi.get.mockImplementation((url: string) => {
      if (url === '/users/me') {
        return Promise.resolve({
          data: { name: 'Ana', locale: 'es', phone: '123', employeeId: null },
        });
      }
      if (url === '/users/me/security-questions') {
        return Promise.resolve({ data: { questions: [] } });
      }
      return Promise.resolve({ data: [] });
    });
    mockedApi.post.mockResolvedValue({ data: { verified: true } });
    mockedApi.patch.mockResolvedValue({ data: { name: 'Ana Pérez', locale: 'es', phone: '555' } });
    mockedApi.put.mockResolvedValue({ data: { configured: true } });
  });

  afterEach(() => {
    cleanup();
    vi.clearAllMocks();
  });

  it('loads the profile and submits the general data', async () => {
    renderView();
    await waitForProfile();

    const name = screen.getByLabelText('Nombre') as HTMLInputElement;
    fireEvent.change(name, { target: { value: '  Ana Pérez  ' } });
    fireEvent.change(screen.getByLabelText('Teléfono'), { target: { value: '555' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(mockedApi.patch).toHaveBeenCalledWith('/users/me', {
        name: 'Ana Pérez',
        locale: 'es',
        phone: '555',
        employeeId: null,
      }),
    );
    expect(setUser).toHaveBeenCalledWith({ name: 'Ana Pérez', locale: 'es', phone: '555' });
  });

  it('validates that the password confirmation matches', async () => {
    renderView();
    await waitForProfile();
    await openSecurityTab();

    fireEvent.change(screen.getByLabelText('Contraseña actual'), { target: { value: 'old-pass' } });
    fireEvent.change(screen.getByLabelText('Nueva contraseña'), {
      target: { value: 'new-password' },
    });
    fireEvent.change(screen.getByLabelText('Confirmar contraseña'), {
      target: { value: 'other-password' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar contraseña' }));

    expect(await screen.findByText('La confirmación de contraseña no coincide')).toBeTruthy();
    expect(mockedApi.patch).not.toHaveBeenCalledWith('/users/me/password', expect.anything());
  });

  it('does not expose the security questions until the password is verified', async () => {
    mockedApi.post.mockRejectedValueOnce({
      response: { data: { message: 'La contraseña actual no es correcta' } },
    });
    renderView();
    await waitForProfile();
    await openSecurityTab();

    expect(screen.queryByLabelText('Pregunta de seguridad 1')).toBeNull();
    fireEvent.change(screen.getByLabelText('Contraseña actual (verificación)'), {
      target: { value: 'wrong' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Verificar contraseña' }));

    await waitFor(() => expect(mockedToast.error).toHaveBeenCalled());
    expect(screen.queryByLabelText('Pregunta de seguridad 1')).toBeNull();
    expect(mockedApi.put).not.toHaveBeenCalled();
  });

  it('rejects duplicate security questions after verification', async () => {
    renderView();
    await waitForProfile();
    await openSecurityTab();
    await unlockSecurity();

    const question = '¿Cuál fue tu primera escuela?';
    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 1'), {
      target: { value: question },
    });
    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 2'), {
      target: { value: question },
    });
    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 3'), {
      target: { value: '¿Cuál fue el nombre de tu primera mascota?' },
    });
    for (const position of [1, 2, 3]) {
      fireEvent.change(screen.getByLabelText(`Respuesta de seguridad ${position}`), {
        target: { value: 'respuesta' },
      });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Guardar preguntas' }));

    expect(await screen.findByText('Selecciona tres preguntas diferentes')).toBeTruthy();
    expect(mockedApi.put).not.toHaveBeenCalled();
  });

  it('sends the verified password with the security answers and locks again', async () => {
    renderView();
    await waitForProfile();
    await openSecurityTab();
    await unlockSecurity();

    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 1'), {
      target: { value: '¿Cuál fue tu primera escuela?' },
    });
    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 2'), {
      target: { value: '¿Cuál fue el nombre de tu primera mascota?' },
    });
    fireEvent.change(screen.getByLabelText('Pregunta de seguridad 3'), {
      target: { value: '¿Cuál es el nombre de tu ciudad de nacimiento?' },
    });
    for (const position of [1, 2, 3]) {
      fireEvent.change(screen.getByLabelText(`Respuesta de seguridad ${position}`), {
        target: { value: 'respuesta' },
      });
    }

    fireEvent.click(screen.getByRole('button', { name: 'Guardar preguntas' }));

    await waitFor(() => expect(mockedApi.put).toHaveBeenCalledTimes(1));
    expect(mockedApi.put).toHaveBeenCalledWith('/users/me/security-questions', {
      currentPassword: 'secret123',
      answers: [
        { position: 1, question: '¿Cuál fue tu primera escuela?', answer: 'respuesta' },
        {
          position: 2,
          question: '¿Cuál fue el nombre de tu primera mascota?',
          answer: 'respuesta',
        },
        {
          position: 3,
          question: '¿Cuál es el nombre de tu ciudad de nacimiento?',
          answer: 'respuesta',
        },
      ],
    });
    expect(await screen.findByText('Verifica tu identidad')).toBeTruthy();
    expect(screen.queryByLabelText('Respuesta de seguridad 1')).toBeNull();
  });

  it('reports server errors without losing the entered data', async () => {
    mockedApi.patch.mockRejectedValueOnce({
      response: { data: { message: 'No se pudo guardar el perfil' } },
    });
    renderView();
    await waitForProfile();

    const name = screen.getByLabelText('Nombre') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Ana Pérez' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() =>
      expect(mockedToast.error).toHaveBeenCalledWith('Error', 'No se pudo guardar el perfil'),
    );
    expect(name.value).toBe('Ana Pérez');
  });
});
