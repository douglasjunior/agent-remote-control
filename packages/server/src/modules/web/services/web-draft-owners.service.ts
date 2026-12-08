import { Injectable } from '@nestjs/common';


/** Which connection created each draft: only that connection discards it, so another client cannot delete a draft whose first message is being prepared. */
@Injectable()
export class WebDraftOwnersService {
  private readonly owners = new Map<string, string>();

  claim(conversationId: string, connectionId: string): void {
    this.owners.set(conversationId, connectionId);
  }

  /** Whether the connection created the draft, which then has no owner. */
  take(conversationId: string, connectionId: string): boolean {
    if (this.owners.get(conversationId) !== connectionId) {
      return false;
    }
    this.owners.delete(conversationId);
    return true;
  }

  /** The drafts of a closed connection have no one left to discard them. */
  release(connectionId: string): void {
    for (const [conversationId, owner] of this.owners) {
      if (owner === connectionId) {
        this.owners.delete(conversationId);
      }
    }
  }
}
