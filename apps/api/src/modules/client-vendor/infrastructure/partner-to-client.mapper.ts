import { Injectable } from '@nestjs/common';

import type { PartnerWithRelations } from '@/core/business-partners/domain/partner.entity';

import { Client } from '../domain/client.entity';

/**
 * Maps PartnerWithRelations → Client entity.
 *
 * ⚠️ Limitation: Business Partners supports multiple contacts per partner,
 * but the legacy Client entity exposes only a single email/phone pair.
 * The mapper uses the primary contact (isPrimary === true) when available,
 * falling back to the first contact in the list.
 * This is a compatibility shim — new code should consume PartnerWithRelations directly.
 */
@Injectable()
export class PartnerToClientMapper {
  toClient(p: PartnerWithRelations): Client {
    const primary = p.contacts?.find((c) => c.isPrimary);
    const address =
      p.addresses?.find((a) => a.type === 'FISCAL' && !a.deletedAt) ??
      p.addresses?.find((a) => !a.deletedAt);

    return new Client(
      p.id,
      p.tenantId,
      p.externalId ?? p.id,
      p.taxId?.type ?? null,
      p.legalName,
      p.clientIdentity?.firstName ?? null,
      p.clientIdentity?.middleName ?? null,
      p.clientIdentity?.lastName ?? null,
      p.clientIdentity?.secondLastName ?? null,
      p.taxId?.value ?? '',
      (primary ?? p.contacts?.[0])?.email ?? null,
      (primary ?? p.contacts?.[0])?.phone ?? null,
      address?.id ?? null,
      p.clientIdentity?.contributorType ?? null,
      p.status === 'ACTIVE',
      p.createdAt,
      p.updatedAt,
      p.deletedAt ?? null,
      address
        ? {
            id: address.id,
            line1: address.line1,
            line2: address.line2 ?? null,
            city: address.city,
            state: address.state,
            country: address.country,
            stateCode: address.stateCode ?? null,
            cityId: address.cityId ?? null,
            postalCode: address.postalCode ?? null,
            latitude: address.latitude ?? null,
            longitude: address.longitude ?? null,
            geoPrecision: address.geoPrecision ?? null,
            geocodedAt: address.geocodedAt ?? null,
            isPrimary: address.isPrimary,
          }
        : null,
    );
  }

  matchesActiveFilter(partner: PartnerWithRelations, isActive?: boolean): boolean {
    if (isActive === undefined) return true;
    return (partner.status === 'ACTIVE') === isActive;
  }
}
