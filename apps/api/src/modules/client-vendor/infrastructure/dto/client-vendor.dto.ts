import { IdentificationType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsEmail,
  IsEnum,
  IsArray,
  IsInt,
  IsBoolean,
  IsIn,
  Matches,
  Min,
  Max,
  IsNumber,
  ValidateNested,
  IsUUID,
} from 'class-validator';

import { PARTNER_TAX_REGIMES } from '@/core/business-partners/domain/partner.entity';

const emptyToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' && value.trim() === '' ? undefined : value;

const trimToUndefined = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() || undefined : value;

export class PartnerListDto {
  @IsOptional() @IsString() search?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) pageSize?: number;
}

export class VendorContactDto {
  @IsOptional() @IsString() id?: string;
  @IsString() @IsNotEmpty() fullName!: string;
  @IsOptional() @IsString() position?: string | null;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string | null;
  @IsOptional() @IsString() phone?: string | null;
  @IsOptional() @IsString() mobile?: string | null;
  @IsOptional() @IsString() identificationType?: string | null;
  @IsOptional() @IsString() identificationNumber?: string | null;
  @IsOptional() @IsBoolean() isPrimary?: boolean;
}

export class VendorAddressDto {
  @IsString() country!: string;
  @IsString() state!: string;
  @IsString() city!: string;
  @IsOptional() @IsString() stateCode?: string;
  @IsOptional() @IsUUID() cityId?: string;
  @IsString() addressLine!: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() postalCode?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}

export class CreateClientDto {
  @IsString() documentId!: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  identificationType?: IdentificationType;
  @IsString() legalName!: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() middleName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() secondLastName?: string;
  @IsString() taxId!: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => VendorAddressDto) address?: VendorAddressDto;
  @IsOptional() @IsString() contributorType?: string;
}

export class UpdateClientDto {
  @IsOptional() @IsString() documentId?: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  identificationType?: IdentificationType;
  @IsOptional() @IsString() legalName?: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() middleName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() secondLastName?: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => VendorAddressDto) address?: VendorAddressDto;
  @IsOptional() @IsString() contributorType?: string;
}

export class CreateVendorDto {
  @IsString() documentId!: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  identificationType?: IdentificationType;
  @IsString() legalName!: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() middleName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() secondLastName?: string;
  @IsString() taxId!: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => VendorAddressDto) address?: VendorAddressDto;
  @IsOptional() @IsBoolean() ownerIsPrimary?: boolean;
  @IsOptional() @IsString() commercialName?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() metadataNotes?: string;
  @IsOptional() @IsString() paymentTerms?: string;
  @IsOptional() @IsString() fiscalCondition?: string;
  @IsOptional() @IsIn(PARTNER_TAX_REGIMES as unknown as string[]) taxRegime?: string;
  @IsOptional()
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsInt()
  @Min(0)
  deliveryDays?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) categoryTags?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) categoryIds?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) brandIds?: string[];
  @IsOptional() @Transform(emptyToUndefined) @Matches(/^[A-Z]{3}$/) defaultCurrency?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VendorContactDto)
  contacts?: VendorContactDto[];
  @IsOptional() @IsString() contactFirstName?: string;
  @IsOptional() @IsString() contactMiddleName?: string;
  @IsOptional() @IsString() contactLastName?: string;
  @IsOptional() @IsString() contactSecondLastName?: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  contactIdentificationType?: IdentificationType;
  @IsOptional() @IsString() contactIdentificationNumber?: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  contactEmail?: string;
  @IsOptional() @IsString() contactPhone?: string;
}

export class UpdateVendorDto {
  @IsOptional() @IsString() documentId?: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  identificationType?: IdentificationType;
  @IsOptional() @IsString() legalName?: string;
  @IsOptional() @IsString() firstName?: string;
  @IsOptional() @IsString() middleName?: string;
  @IsOptional() @IsString() lastName?: string;
  @IsOptional() @IsString() secondLastName?: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() addressId?: string;
  @IsOptional() @ValidateNested() @Type(() => VendorAddressDto) address?: VendorAddressDto;
  @IsOptional() @IsBoolean() ownerIsPrimary?: boolean;
  @IsOptional() @IsString() commercialName?: string;
  @IsOptional() @IsString() website?: string;
  @IsOptional() @IsString() metadataNotes?: string;
  @IsOptional() @IsString() paymentTerms?: string;
  @IsOptional() @IsString() fiscalCondition?: string;
  @IsOptional() @IsIn(PARTNER_TAX_REGIMES as unknown as string[]) taxRegime?: string;
  @IsOptional()
  @Transform(({ value }) => (value == null ? value : Number(value)))
  @IsInt()
  @Min(0)
  deliveryDays?: number;
  @IsOptional() @IsArray() @IsString({ each: true }) categoryTags?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) categoryIds?: string[];
  @IsOptional() @IsArray() @IsString({ each: true }) brandIds?: string[];
  @IsOptional() @Transform(emptyToUndefined) @Matches(/^[A-Z]{3}$/) defaultCurrency?: string;
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VendorContactDto)
  contacts?: VendorContactDto[];
  @IsOptional() @IsString() contactFirstName?: string;
  @IsOptional() @IsString() contactMiddleName?: string;
  @IsOptional() @IsString() contactLastName?: string;
  @IsOptional() @IsString() contactSecondLastName?: string;
  @IsOptional()
  @Transform(emptyToUndefined)
  @IsEnum(IdentificationType)
  contactIdentificationType?: IdentificationType;
  @IsOptional() @IsString() contactIdentificationNumber?: string;
  @IsOptional()
  @Transform(trimToUndefined)
  @IsEmail({}, { message: 'El correo no es válido' })
  contactEmail?: string;
  @IsOptional() @IsString() contactPhone?: string;
}
