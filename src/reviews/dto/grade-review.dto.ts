import { ApiProperty } from '@nestjs/swagger';
import { IsInt, Max, Min } from 'class-validator';

export class GradeReviewDto {
  @ApiProperty({
    example: 4,
    minimum: 0,
    maximum: 5,
    description: 'SM-2 recall grade: 0 blackout, 3 correct with effort, 5 perfect. Below 3 is a lapse.',
  })
  @IsInt()
  @Min(0)
  @Max(5)
  grade!: number;
}
