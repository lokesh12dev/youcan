import { Transform } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreateEquipmentDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @Matches(/^[A-Z0-9][A-Z0-9_.-]{0,39}$/)
  assetTag: string;

  @IsString()
  @MaxLength(100)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  serialNumber?: string;
}

class EquipmentEventDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  date: string;
}

export class EquipmentMaintenanceDto extends EquipmentEventDto {
  @IsString()
  @MaxLength(100)
  title: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  detail?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  nextServiceDate?: string;

  @IsIn(['ACTIVE', 'OUT_OF_SERVICE'])
  resultingStatus: 'ACTIVE' | 'OUT_OF_SERVICE';
}

export class CapitalizeEquipmentDto extends EquipmentEventDto {
  @Matches(/^[1-9]\d{0,14}$/)
  acquisitionMinor: string;

  @Matches(/^(0|[1-9]\d{0,14})$/)
  residualMinor: string;

  @IsInt()
  @Min(1)
  @Max(600)
  usefulLifeMonths: number;

  @Matches(/^[a-z0-9]{20,32}$/)
  financialAccountId: string;
}

export class DepreciateEquipmentDto extends EquipmentEventDto {}

export class DisposeEquipmentDto extends EquipmentEventDto {
  @Matches(/^(0|[1-9]\d{0,14})$/)
  proceedsMinor: string;

  @IsOptional()
  @Matches(/^[a-z0-9]{20,32}$/)
  financialAccountId?: string;
}
