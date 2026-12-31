import { Controller, HttpCode, Post } from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import type { WaitingListEntry } from '@repo/shared';
import type { User } from '../../users/user.js';
import { WaitingListService } from './waiting-list.service.js';

@Controller('waiting-list')
export class WaitingListController {
  constructor(private readonly waitingList: WaitingListService) {}

  /** 200 and not 201, because joining again creates nothing and has to answer the same. */
  @Post()
  @HttpCode(200)
  @Can.Anyone()
  join(@CurrentUser() user: User): Promise<WaitingListEntry<Date>> {
    return this.waitingList.join(user);
  }
}
