import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';

@Injectable()
export class PlatformAdminGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const configuredEmails = (process.env.PLATFORM_ADMIN_EMAILS ?? '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean);

    if (configuredEmails.length === 0) {
      throw new ServiceUnavailableException('Platform admin access is not configured');
    }

    const email = context.switchToHttp().getRequest().user?.email?.trim().toLowerCase();
    if (!email || !configuredEmails.includes(email)) {
      throw new ForbiddenException('Platform admin access required');
    }

    return true;
  }
}
