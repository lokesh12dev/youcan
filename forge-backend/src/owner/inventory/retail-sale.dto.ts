import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString,
  Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

class RetailSaleLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  productId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;

  @Matches(/^(0|[1-9]\d{0,11})$/)
  unitPriceMinor: string;

  @IsOptional()
  @Matches(/^[a-z0-9]{20,32}$/)
  taxCodeId?: string;
}

export class CreateRetailSaleDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @Matches(/^[a-z0-9]{20,32}$/)
  financialAccountId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  postingDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  paymentReference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((line: RetailSaleLineDto) => line?.productId)
  @ValidateNested({ each: true })
  @Type(() => RetailSaleLineDto)
  lines: RetailSaleLineDto[];
}
