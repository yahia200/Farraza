import { Injectable } from '@nestjs/common';
import type { User } from '../users/user.js';
import type { SendFeedbackDto } from './dto/send-feedback.dto.js';
import { FeedbackRepository } from './feedback.repository.js';

@Injectable()
export class FeedbackService {
  constructor(private readonly feedback: FeedbackRepository) {}

  /** Anyone signed in may send it, whatever their role and with or without a Company. */
  async send(user: User, { message, page }: SendFeedbackDto): Promise<void> {
    await this.feedback.create({ userId: user.id, message, page: page ?? null });
  }
}
