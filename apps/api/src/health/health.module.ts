import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { RECHECK_QUEUE } from '../recheck/recheck.constants.js';
import { HealthController } from './health.controller.js';

@Module({
  // The queue's connection is global (`BullModule.forRootAsync` in RecheckModule); this only
  // gives the controller a handle on the Re-check queue to ask it for its counts. The handle is a
  // separate Queue with its own connection, so it says nothing about the one Re-check uses:
  // `QueueStartup` waits for that one before the API listens.
  imports: [BullModule.registerQueue({ name: RECHECK_QUEUE })],
  controllers: [HealthController],
})
export class HealthModule {}
