import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiQuery, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { toDateKey } from '../scheduler/dates';
import { InsightsService, WeeklyInsights } from './insights.service';

@ApiTags('insights')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('insights')
export class InsightsController {
  constructor(private readonly insights: InsightsService) {}

  @Get('weekly')
  @ApiQuery({ name: 'from', required: false, example: '2026-12-06' })
  @ApiQuery({ name: 'days', required: false, example: 7 })
  @ApiOperation({ summary: 'Minutes per subject, planned versus actual, and per-day totals' })
  weekly(
    @CurrentUser() user: AuthUser,
    @Query('from') from?: string,
    @Query('days') days?: string,
  ): Promise<WeeklyInsights> {
    const start = from ?? toDateKey(new Date());
    const count = Math.min(Math.max(Number(days ?? 7) || 7, 1), 31);
    return this.insights.weekly(user.userId, start, count);
  }
}
