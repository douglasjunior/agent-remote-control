import { Column, Entity, PrimaryColumn } from 'typeorm';


/** The push subscription of one device; the endpoint is unique per browser profile, so it identifies the device. */
@Entity('push_subscription')
export class PushSubscriptionEntity {
  @PrimaryColumn({ type: 'text' })
  endpoint: string;

  @Column({ type: 'text' })
  p256dh: string;

  @Column({ type: 'text' })
  auth: string;

  @Column({ name: 'created_at', type: 'text' })
  createdAt: string;

  /** The count of consecutive answers that said the subscription is gone, `0` while the push service accepts it. */
  @Column({ name: 'failure_count', type: 'integer', default: 0 })
  failureCount: number;

  /** When the first of those answers came; `NULL` while there is none. */
  @Column({ name: 'failing_since', type: 'text', nullable: true })
  failingSince: string | null;
}
