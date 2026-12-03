import { Inject, Injectable } from '@nestjs/common';

import { IPushSubscriptionStorePort } from '../ports/push-subscription-store.port.js';


@Injectable()
export class RemovePushSubscriptionUseCase {
  constructor(@Inject(IPushSubscriptionStorePort) private readonly store: IPushSubscriptionStorePort) {}

  execute(endpoint: string): Promise<void> {
    return this.store.remove(endpoint);
  }
}
