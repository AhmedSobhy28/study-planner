import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class GradeSessionDto {
  @ApiProperty({ example: 4, minimum: 0, maximum: 5, description: '0 blackout, 5 perfect recall. Same scale as SM-2.' })
  @IsInt()
  @Min(0)
  @Max(5)
  grade!: number;
}
