import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, IsString,
  Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

const internalId = /^[a-z0-9]{20,32}$/;

class RequestLineDto {
  @Matches(internalId)
  productId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;
}

export class CreatePurchaseRequestDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((row: RequestLineDto) => row?.productId)
  @ValidateNested({ each: true })
  @Type(() => RequestLineDto)
  lines: RequestLineDto[];
}

export class DecidePurchaseDto {
  @IsIn(['APPROVED', 'REJECTED'])
  status: 'APPROVED' | 'REJECTED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}

class OrderPriceDto {
  @Matches(internalId)
  requestLineId: string;

  @Matches(/^(0|[1-9]\d{0,11})$/)
  unitPriceMinor: string;
}

export class IssuePurchaseOrderDto {
  @Matches(internalId)
  supplierId: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((row: OrderPriceDto) => row?.requestLineId)
  @ValidateNested({ each: true })
  @Type(() => OrderPriceDto)
  lines: OrderPriceDto[];
}

export class PurchaseListQuery {
  @IsOptional()
  @Matches(internalId)
  after?: string;

  @IsOptional()
  @IsIn(['SUBMITTED', 'APPROVED', 'REJECTED', 'ORDERED'])
  status?: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ORDERED';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}
