import { IsString, IsNotEmpty, IsOptional, IsEnum, Matches } from 'class-validator';

export enum SubscriptionPlan {
  FREE = 'free',
  STARTER = 'starter',
  BUSINESS = 'business',
  ENTERPRISE = 'enterprise',
}

export class CreateTenantDto {
  @IsString()
  @IsNotEmpty()
  slug: string;

  @IsString()
  @IsNotEmpty()
  legalName: string;

  @IsString()
  @IsNotEmpty()
  taxId: string;

  @IsString()
  @IsOptional()
  @Matches(/^[A-Za-z]{2}$/)
  country?: string;

  @IsString()
  @IsOptional()
  baseCurrency?: string;

  @IsString()
  @IsOptional()
  timezone? = 'UTC';

  @IsEnum(SubscriptionPlan)
  @IsOptional()
  subscriptionPlan? = SubscriptionPlan.FREE;

  @IsString()
  @IsNotEmpty()
  adminEmail: string;

  @IsString()
  @IsNotEmpty()
  adminName: string;
}
