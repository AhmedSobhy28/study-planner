import { Body, Controller, Get, Param, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { StudySession } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { EndSessionDto } from './dto/end-session.dto';
import { GradeSessionDto } from './dto/grade-session.dto';
import { StartSessionDto } from './dto/start-session.dto';
import { GradeSessionOutcome, SessionsService } from './sessions.service';

@ApiTags('sessions')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('sessions')
export class SessionsController {
  constructor(private readonly sessions: SessionsService) {}

  @Post()
  @ApiOperation({ summary: 'Start a sitting on a task' })
  start(@CurrentUser() user: AuthUser, @Body() dto: StartSessionDto): Promise<StudySession> {
    return this.sessions.start(user.userId, dto.taskId, dto.plannedMinutes);
  }

  @Patch(':id/end')
  @ApiOperation({ summary: 'End a sitting: actual minutes, and DONE / PARTIAL / SKIPPED' })
  end(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: EndSessionDto,
  ): Promise<StudySession> {
    return this.sessions.end(user.userId, id, dto.actualMinutes, dto.outcome);
  }

  @Post(':id/grade')
  @ApiOperation({ summary: 'Grade a finished sitting 0-5 and reschedule the task with SM-2' })
  grade(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: GradeSessionDto,
  ): Promise<GradeSessionOutcome> {
    return this.sessions.grade(user.userId, id, dto.grade);
  }

  @Get()
  @ApiQuery({ name: 'limit', required: false, example: 20 })
  @ApiOperation({ summary: 'Recent sittings, newest first' })
  list(@CurrentUser() user: AuthUser, @Query('limit') limit?: string): Promise<StudySession[]> {
    return this.sessions.list(user.userId, limit ? Number(limit) : 20);
  }
}
