import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { SessionOutcome } from '@prisma/client';
import { IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';

export class EndSessionDto {
  @ApiProperty({ example: 42, description: 'Minutes actually spent' })
  @IsInt()
  @Min(0)
  @Max(600)
  actualMinutes!: number;

  @ApiPropertyOptional({
    enum: SessionOutcome,
    description: 'How it ended. Left out, it is DONE when the minutes met the plan, PARTIAL above zero, else SKIPPED.',
  })
  @IsOptional()
  @IsEnum(SessionOutcome)
  outcome?: SessionOutcome;
}
