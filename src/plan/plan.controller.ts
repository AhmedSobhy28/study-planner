import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { DeferTaskDto } from './dto/defer-task.dto';
import { PlanQueryDto } from './dto/plan-query.dto';
import { DeferResult, PlanResult, PlanService } from './plan.service';

@ApiTags('plan')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('plan')
export class PlanController {
  constructor(private readonly plan: PlanService) {}

  @Get()
  @ApiOperation({ summary: 'The plan for a date range, computed and not saved' })
  get(@CurrentUser() user: AuthUser, @Query() query: PlanQueryDto): Promise<PlanResult> {
    return this.plan.getPlan(user.userId, query.from, query.days ?? 7);
  }

  @Get('stored')
  @ApiOperation({ summary: 'The plan as stored: committed slots plus what did not fit' })
  stored(@CurrentUser() user: AuthUser, @Query() query: PlanQueryDto): Promise<PlanResult> {
    return this.plan.storedPlan(user.userId, query.from, query.days ?? 7);
  }

  @Get('today')
  @ApiOperation({ summary: "Today's study slots" })
  today(@CurrentUser() user: AuthUser): Promise<PlanResult> {
    return this.plan.getToday(user.userId);
  }

  @Post('defer')
  @ApiOperation({ summary: 'Pull a deferred task into today, or push it to tomorrow' })
  defer(@CurrentUser() user: AuthUser, @Body() body: DeferTaskDto): Promise<DeferResult> {
    return this.plan.defer(user.userId, body.taskId, body.action);
  }

  @Post('generate')
  @ApiOperation({ summary: 'Regenerate and save the plan for a date range' })
  generate(@CurrentUser() user: AuthUser, @Body() body: PlanQueryDto): Promise<PlanResult> {
    return this.plan.generate(user.userId, body.from, body.days ?? 7);
  }
}
