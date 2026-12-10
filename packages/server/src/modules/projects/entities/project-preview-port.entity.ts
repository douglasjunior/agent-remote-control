import { Column, Entity, PrimaryColumn } from 'typeorm';


/** The loopback port a service of a project folder's previews was given last, reused across restarts when free. */
@Entity('project_preview_port')
export class ProjectPreviewPortEntity {
  @PrimaryColumn({ type: 'text' })
  project: string;

  @PrimaryColumn({ type: 'text' })
  service: string;

  @Column({ type: 'integer' })
  port: number;
}
