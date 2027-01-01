import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';

export interface NewFeedback {
  userId: string;
  message: string;
  page: string | null;
}

@Injectable()
export class FeedbackRepository {
  constructor(private readonly prisma: PrismaService) {}

  async create(feedback: NewFeedback): Promise<void> {
    await this.prisma.db.orm.public.Feedback.create(feedback);
  }
}
