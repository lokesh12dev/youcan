import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsString, Matches,
  Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

class PurchaseReturnLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  receiptLineId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;
}

export class PurchaseReturnDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  postingDate: string;

  @IsString()
  @MaxLength(500)
  reason: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((line: PurchaseReturnLineDto) => line?.receiptLineId)
  @ValidateNested({ each: true })
  @Type(() => PurchaseReturnLineDto)
  lines: PurchaseReturnLineDto[];
}
