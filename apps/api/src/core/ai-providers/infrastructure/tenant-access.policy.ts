import { ForbiddenException } from '@nestjs/common';

/**
 * Tenant admins act only on their own tenant; platform admins
 * (PLATFORM_ADMIN_EMAILS, same policy as PlatformAdminGuard) may act on any tenant.
 * Shared by AI tenant-scoped controllers (config, chat, ...).
 */
export function assertTenantAccess(user: any, tenantId: string, action: string): void {
  if (user?.effectiveTenantId === tenantId) {
    return;
  }
  const platformAdminEmails = (process.env.PLATFORM_ADMIN_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
  const email = user?.email?.trim().toLowerCase();
  if (email && platformAdminEmails.includes(email)) {
    return;
  }
  throw new ForbiddenException(`Cannot ${action} another tenant`);
}
