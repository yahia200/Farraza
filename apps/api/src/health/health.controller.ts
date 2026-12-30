import { Controller, Get } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import { Public } from '@nestjs/authentication';

/**
 * The Cloud Run startup probe (docs/deploy.md) calls this before a new revision gets traffic, so
 * it must fail when the database is unreachable. An error is left to propagate: Nest answers 500,
 * which fails the probe.
 */
@Public()
@Controller('health')
export class HealthController {
    constructor(private readonly prisma: PrismaService) {}

    @Get()
    async getHealth() {
        await this.prisma.db.orm.public.User.limit(1).all();
        return 'OK';
    }
}
