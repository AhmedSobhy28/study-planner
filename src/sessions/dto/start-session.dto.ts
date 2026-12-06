import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, Max, Min } from 'class-validator';

export class StartSessionDto {
  @ApiProperty({ example: 'task_123', description: 'The task this sitting works on' })
  @IsString()
  taskId!: string;

  @ApiPropertyOptional({ example: 50, description: 'Minutes the plan gave this sitting' })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(600)
  plannedMinutes?: number;
}
