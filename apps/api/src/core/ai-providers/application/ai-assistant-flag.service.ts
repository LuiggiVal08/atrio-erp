import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';

/** Per-integration opt-in flag for scoped AI assistants (Tenant.settings.aiProvider.assistants). */
@Injectable()
export class AIAssistantFlagService {
  constructor(private readonly prisma: PrismaService) {}

  async isEnabled(
    tenantId: string,
    assistantKey: string,
    env: NodeJS.ProcessEnv = process.env,
  ): Promise<boolean> {
    if (env.AI_ASSISTANTS_ENABLED === 'false') return false;
    const envKey = `AI_ASSISTANT_${assistantKey.toUpperCase().replace(/[^A-Z0-9]/g, '_')}_ENABLED`;
    if (env[envKey] === 'true') return true;
    const tenant = await this.prisma.tenant.findUnique({
      where: { id: tenantId },
      select: { settings: true },
    });
    const settings = tenant?.settings as Record<string, unknown> | null | undefined;
    const aiProvider = settings?.aiProvider as Record<string, unknown> | null | undefined;
    const assistants = aiProvider?.assistants as Record<string, unknown> | null | undefined;
    return assistants?.[assistantKey] === true;
  }
}
