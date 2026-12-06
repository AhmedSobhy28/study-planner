import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Review } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AuthUser, CurrentUser } from '../common/current-user.decorator';
import { GradeReviewDto } from './dto/grade-review.dto';
import { ReviewOutcome, ReviewsService } from './reviews.service';

@ApiTags('reviews')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks/:taskId/reviews')
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}

  @Post()
  @ApiOperation({ summary: 'Grade a review and reschedule the task with SM-2' })
  grade(
    @CurrentUser() user: AuthUser,
    @Param('taskId') taskId: string,
    @Body() dto: GradeReviewDto,
  ): Promise<ReviewOutcome> {
    return this.reviews.grade(user.userId, taskId, dto.grade);
  }

  @Get()
  @ApiOperation({ summary: 'Review history for a task, newest first' })
  history(@CurrentUser() user: AuthUser, @Param('taskId') taskId: string): Promise<Review[]> {
    return this.reviews.history(user.userId, taskId);
  }
}
