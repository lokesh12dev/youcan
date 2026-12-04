import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString,
  Matches, Max, MaxLength, Min, ValidateNested,
} from 'class-validator';

class GoodsReceiptLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  orderLineId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;
}

export class CreateGoodsReceiptDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @Matches(/^[a-z0-9]{20,32}$/)
  warehouseId: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  receivedDate: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  supplierDeliveryReference?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((row: GoodsReceiptLineDto) => row?.orderLineId)
  @ValidateNested({ each: true })
  @Type(() => GoodsReceiptLineDto)
  lines: GoodsReceiptLineDto[];
}
