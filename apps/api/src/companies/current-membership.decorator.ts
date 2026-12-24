import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { CallerMembership } from './company.js';

export const CurrentMembership = createParamDecorator(
  (_data: unknown, context: ExecutionContext): CallerMembership =>
    context.switchToHttp().getRequest().membership,
);