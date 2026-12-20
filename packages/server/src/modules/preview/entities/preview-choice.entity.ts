import { Column, Entity, PrimaryColumn } from 'typeorm';


/** The preview (a web service) the person chose for a project in a conversation. */
@Entity('preview_choice')
export class PreviewChoiceEntity {
  @PrimaryColumn({ name: 'conversation_id', type: 'text' })
  conversationId: string;

  @PrimaryColumn({ type: 'text' })
  project: string;

  @Column({ type: 'text' })
  service: string;
}
