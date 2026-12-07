import { ApiProperty } from '@nestjs/swagger';
import { IsString, MaxLength, MinLength } from 'class-validator';

export class ParseSyllabusDto {
  @ApiProperty({
    example: 'Computer Networks: Subnetting practice 45 min\nOperating Systems: Round robin 1h due 2026-12-20',
    description: 'The syllabus as pasted, one piece of work per line',
  })
  @IsString()
  @MinLength(1)
  @MaxLength(20000)
  text!: string;
}
