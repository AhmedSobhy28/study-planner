import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';

export class QuickAddDto {
  @ApiProperty({ example: 'read chapter 3 tomorrow 45m' })
  @IsString()
  @MinLength(3)
  @MaxLength(200)
  text!: string;

  @ApiPropertyOptional({ example: 'subj_123', description: 'Defaults to your first subject' })
  @IsOptional()
  @IsString()
  subjectId?: string;

  @ApiPropertyOptional({ example: 3, minimum: 1, maximum: 5 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(5)
  priority?: number;
}
