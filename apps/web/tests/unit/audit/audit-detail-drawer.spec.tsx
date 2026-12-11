import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuditDetailDrawer } from '@/modules/audit/components/AuditDetailDrawer';
import type { AuditLogItem, LoginHistoryItem, SystemEventItem } from '@/modules/audit/types';

vi.mock('@/shared/hooks/useTranslation', () => ({
  useTranslation: () => ({ t: (key: string) => key, locale: 'en-US' }),
}));

afterEach(() => cleanup());

const auditItem: AuditLogItem = {
  id: 'log-1',
  entityType: 'Product',
  entityId: 'p-1',
  resource: 'products',
  action: 'UPDATE',
  before: { name: 'Old' },
  after: { name: 'New' },
  userId: 'user-1',
  tenantId: 'tenant-1',
  ipAddress: '10.0.0.1',
  userAgent: 'agent',
  createdAt: '2026-01-01T00:00:00Z',
};

const loginItem: LoginHistoryItem = {
  id: 'login-1',
  tenantId: 'tenant-1',
  userId: 'user-1',
  email: 'admin@test.com',
  status: 'FAILED',
  failureReason: 'INVALID_PASSWORD',
  ipAddress: null,
  userAgent: null,
  createdAt: '2026-01-01T00:00:00Z',
};

const eventItem: SystemEventItem = {
  id: 'event-1',
  tenantId: 'tenant-1',
  severity: 'WARN',
  source: 'auth',
  type: 'ACCOUNT_LOCKED',
  message: 'Account locked',
  metadata: null,
  createdAt: '2026-01-01T00:00:00Z',
};

describe('AuditDetailDrawer', () => {
  it('shows before and after values for audit logs', () => {
    render(<AuditDetailDrawer item={auditItem} onClose={vi.fn()} />);

    expect(screen.getByText('audit.detail.before')).toBeInTheDocument();
    expect(screen.getByText(/"name": "Old"/)).toBeInTheDocument();
    expect(screen.getByText(/"name": "New"/)).toBeInTheDocument();
  });

  it('shows the failure reason for login history', () => {
    render(<AuditDetailDrawer item={loginItem} onClose={vi.fn()} />);

    expect(screen.getByText('audit.detail.reason')).toBeInTheDocument();
    expect(screen.getByText('INVALID_PASSWORD')).toBeInTheDocument();
  });

  it('shows severity and message for system events', () => {
    render(<AuditDetailDrawer item={eventItem} onClose={vi.fn()} />);

    expect(screen.getByText('audit.detail.severity')).toBeInTheDocument();
    expect(screen.getByText('Account locked')).toBeInTheDocument();
  });
});
