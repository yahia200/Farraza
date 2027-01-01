import { ConflictException, Injectable } from '@nestjs/common';
import { BETA_HAS_PLACES, type WaitingListEntry } from '@repo/shared';
import type { User } from '../../users/user.js';
import { CompaniesService, creationRefused } from '../companies.service.js';
import { WaitingListRepository } from './waiting-list.repository.js';

@Injectable()
export class WaitingListService {
  constructor(
    private readonly companies: CompaniesService,
    private readonly waitingList: WaitingListRepository,
  ) {}

  /**
   * Only for a User whom nothing but the full Beta stops from creating a Company. Joining again
   * answers the same and keeps the first date. A place can come free between the check and the
   * insert; the User then finds the form the next time they look.
   */
  async join(user: User): Promise<WaitingListEntry<Date>> {
    const refusal = await this.companies.creationRefusal(user);
    if (refusal === null) throw new ConflictException(BETA_HAS_PLACES.message, { errorCode: BETA_HAS_PLACES.code });
    if (refusal !== 'beta_full') throw creationRefused(refusal);
    return this.waitingList.join(user.id);
  }
}
