import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Subject } from '@prisma/client';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreateSubjectDto } from './dto/create-subject.dto';
import { UpdateSubjectDto } from './dto/update-subject.dto';
import { SubjectsService } from './subjects.service';

@ApiTags('subjects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('subjects')
export class SubjectsController {
  constructor(private readonly subjects: SubjectsService) {}

  @Get()
  @ApiOperation({ summary: 'List your subjects' })
  list(@CurrentUser() user: AuthUser): Promise<Subject[]> {
    return this.subjects.list(user.userId);
  }

  @Post()
  @ApiOperation({ summary: 'Create a subject' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateSubjectDto): Promise<Subject> {
    return this.subjects.create(user.userId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Rename a subject or change its colour' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateSubjectDto,
  ): Promise<Subject> {
    return this.subjects.update(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a subject and its tasks' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.subjects.remove(user.userId, id);
  }
}
