import { Transform } from 'class-transformer';
import { IsBoolean, IsISO8601, IsOptional, IsString, Matches, MaxLength } from 'class-validator';

const timestampWithZone = /T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/;

export class CreateEmployeeDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value)
  @Matches(/^[A-Z0-9][A-Z0-9_.-]{0,39}$/)
  code: string;

  @IsString()
  @MaxLength(100)
  fullName: string;

  @IsString()
  @MaxLength(100)
  jobTitle: string;

  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  hiredOn: string;
}

export class EmployeeShiftDto {
  @Matches(/^[A-Za-z0-9_-]{8,80}$/)
  idempotencyKey: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(timestampWithZone)
  startsAt: string;

  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(timestampWithZone)
  endsAt: string;
}

export class StaffAttendanceDto {
  @IsBoolean()
  absent: boolean;

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(timestampWithZone)
  checkedInAt?: string;

  @IsOptional()
  @IsISO8601({ strict: true, strictSeparator: true })
  @Matches(timestampWithZone)
  checkedOutAt?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;
}
