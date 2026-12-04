import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString, Max,
  Matches, MaxLength, Min, ValidateNested,
} from 'class-validator';

class StockOperationDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  postingDate: string;

  @IsString()
  @MaxLength(500)
  reason: string;
}

class StockIssueLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  productId: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  quantityMilli: number;
}

export class StockIssueDto extends StockOperationDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((line: StockIssueLineDto) => line?.productId)
  @ValidateNested({ each: true })
  @Type(() => StockIssueLineDto)
  lines: StockIssueLineDto[];
}

class StockCountLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  productId: string;

  @Matches(/^(0|[1-9]\d{0,15})$/)
  expectedQuantityMilli: string;

  @Matches(/^(0|[1-9]\d{0,15})$/)
  countedQuantityMilli: string;

  @IsOptional()
  @Matches(/^(0|[1-9]\d{0,11})$/)
  unitCostMinor?: string;
}

export class StockCountDto extends StockOperationDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ArrayUnique((line: StockCountLineDto) => line?.productId)
  @ValidateNested({ each: true })
  @Type(() => StockCountLineDto)
  lines: StockCountLineDto[];
}
