import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString,
  Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

class PurchaseBillLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  receiptLineId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;

  @Matches(/^(0|[1-9]\d{0,11})$/)
  unitPriceMinor: string;

  @Matches(/^(0|[1-9]\d{0,17})$/)
  netMinor: string;

  @IsOptional()
  @Matches(/^[a-z0-9]{20,32}$/)
  taxCodeId?: string;

  @IsOptional()
  @Matches(/^(0|[1-9]\d{0,17})$/)
  taxMinor?: string;
}

export class CreatePurchaseBillDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @IsString()
  @MaxLength(100)
  supplierInvoiceNumber: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  invoiceDate: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dueDate: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  postingDate: string;

  @Matches(/^(0|[1-9]\d{0,17})$/)
  totalMinor: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((line: PurchaseBillLineDto) => line?.receiptLineId)
  @ValidateNested({ each: true })
  @Type(() => PurchaseBillLineDto)
  lines: PurchaseBillLineDto[];
}
