import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, Matches, Min, ValidateNested,
} from 'class-validator';

class PayrollLineDto {
  @Matches(/^[a-z0-9]{20,32}$/)
  employeeId: string;

  @Matches(/^[1-9]\d{0,12}$/)
  grossMinor: string;

  @Matches(/^(0|[1-9]\d{0,12})$/)
  withholdingMinor: string;
}

export class PreparePayrollDto {
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  month: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedRevision?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ArrayUnique((line: PayrollLineDto) => line?.employeeId)
  @ValidateNested({ each: true })
  @Type(() => PayrollLineDto)
  lines: PayrollLineDto[];
}

export class PostPayrollDto {
  @IsInt()
  @Min(1)
  expectedRevision: number;
}
