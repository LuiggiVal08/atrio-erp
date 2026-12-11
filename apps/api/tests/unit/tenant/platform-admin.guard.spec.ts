import { ExecutionContext, ForbiddenException, ServiceUnavailableException } from '@nestjs/common';

import { PlatformAdminGuard } from '../../../src/common/auth/platform-admin.guard';

describe('PlatformAdminGuard', () => {
  const guard = new PlatformAdminGuard();
  const originalEmails = process.env.PLATFORM_ADMIN_EMAILS;

  afterEach(() => {
    if (originalEmails === undefined) delete process.env.PLATFORM_ADMIN_EMAILS;
    else process.env.PLATFORM_ADMIN_EMAILS = originalEmails;
  });

  function context(email?: string): ExecutionContext {
    return {
      switchToHttp: () => ({ getRequest: () => ({ user: email ? { email } : undefined }) }),
    } as ExecutionContext;
  }

  it('fails closed when no platform administrators are configured', () => {
    delete process.env.PLATFORM_ADMIN_EMAILS;
    expect(() => guard.canActivate(context('admin@example.test'))).toThrow(
      ServiceUnavailableException,
    );
  });

  it('allows an email in the comma-separated allowlist case-insensitively', () => {
    process.env.PLATFORM_ADMIN_EMAILS = ' first@example.test, Admin@Example.Test ';
    expect(guard.canActivate(context('admin@example.test'))).toBe(true);
  });

  it('rejects authenticated users outside the allowlist', () => {
    process.env.PLATFORM_ADMIN_EMAILS = 'admin@example.test';
    expect(() => guard.canActivate(context('user@example.test'))).toThrow(ForbiddenException);
  });
});
