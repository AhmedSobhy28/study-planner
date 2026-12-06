import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsString } from 'class-validator';

export class DeferTaskDto {
  @ApiProperty({ example: 'task_123', description: 'The task to move' })
  @IsString()
  taskId!: string;

  @ApiProperty({ enum: ['today', 'tomorrow'], example: 'today', description: 'Pull the task into today, or push it to tomorrow' })
  @IsIn(['today', 'tomorrow'])
  action!: 'today' | 'tomorrow';
}
