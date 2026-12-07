import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Task } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { CreateTaskDto } from './dto/create-task.dto';
import { QueryTasksDto } from './dto/query-tasks.dto';
import { ParseSyllabusDto } from './dto/parse-syllabus.dto';
import { QuickAddDto } from './dto/quick-add.dto';
import { UpdateTaskDto } from './dto/update-task.dto';
import { TasksService } from './tasks.service';

@ApiTags('tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  @ApiOperation({ summary: 'List your tasks (active by default)' })
  list(@CurrentUser() user: AuthUser, @Query() query: QueryTasksDto): Promise<Task[]> {
    return this.tasks.list(user.userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'One task' })
  get(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<Task> {
    return this.tasks.getOwned(user.userId, id);
  }

  @Post('quick-add')
  @ApiOperation({ summary: 'Add a task from one line of text: "read chapter 3 tomorrow 45m"' })
  quickAdd(@CurrentUser() user: AuthUser, @Body() dto: QuickAddDto) {
    return this.tasks.quickAdd(user.userId, dto);
  }

  @Post('parse-syllabus')
  @ApiOperation({
    summary: 'Read a pasted syllabus into task rows without saving anything',
    description:
      'One row per line: an optional subject, a title, minutes and a deadline. Rows the parser could not use come back in `skipped`; minutes it had to assume are flagged. Nothing is written until you POST /tasks.',
  })
  parseSyllabus(@CurrentUser() user: AuthUser, @Body() dto: ParseSyllabusDto) {
    return this.tasks.parseSyllabus(user.userId, dto.text);
  }

  @Post()
  @ApiOperation({ summary: 'Add a task to one of your subjects' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateTaskDto): Promise<Task> {
    return this.tasks.create(user.userId, dto);
  }

  @Patch(':id')
  @ApiOperation({ summary: 'Edit a task, or mark it DONE / ARCHIVED' })
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateTaskDto,
  ): Promise<Task> {
    return this.tasks.update(user.userId, id, dto);
  }

  @Delete(':id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Delete a task and its slots and reviews' })
  async remove(@CurrentUser() user: AuthUser, @Param('id') id: string): Promise<void> {
    await this.tasks.remove(user.userId, id);
  }
}
