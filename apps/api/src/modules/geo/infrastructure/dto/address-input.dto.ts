import { Transform } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import type { AddressData } from '../../domain/address-data';

const uppercase = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class AddressInputDto implements AddressData {
  @Transform(uppercase)
  @IsString()
  @Length(2, 2)
  country!: string;

  @IsOptional() @IsString() @MaxLength(16) stateCode?: string;
  @IsOptional() @IsUUID() cityId?: string;
  @IsString() @MaxLength(100) state!: string;
  @IsString() @MaxLength(100) city!: string;
  @IsString() @MaxLength(200) addressLine!: string;
  @IsOptional() @IsString() @MaxLength(200) reference?: string;
  @IsOptional() @IsString() @MaxLength(20) postalCode?: string;
  @IsOptional() @IsNumber() @Min(-90) @Max(90) latitude?: number;
  @IsOptional() @IsNumber() @Min(-180) @Max(180) longitude?: number;
}
