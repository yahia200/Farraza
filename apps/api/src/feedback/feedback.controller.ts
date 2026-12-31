import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle, minutes } from '@nestjs/throttler';
import type { User } from '../users/user.js';
import {
  sendFeedbackSchema,
  type SendFeedbackDto,
} from './dto/send-feedback.dto.js';
import { FeedbackService } from './feedback.service.js';

@Controller('feedback')
export class FeedbackController {
  constructor(private readonly feedback: FeedbackService) {}

  /** Every call adds a row, so the limit is far below the global one. */
  @Post()
  @HttpCode(204)
  @Can.Anyone()
  @Throttle({ default: { limit: 10, ttl: minutes(10) } })
  send(
    @CurrentUser() user: User,
    @Body({ schema: sendFeedbackSchema }) dto: SendFeedbackDto,
  ): Promise<void> {
    return this.feedback.send(user, dto);
  }
}
