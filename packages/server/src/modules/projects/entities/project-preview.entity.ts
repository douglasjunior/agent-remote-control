import { Column, Entity, PrimaryColumn } from 'typeorm';


/** How a project runs its previews, one row per project folder of the workspace. */
@Entity('project_preview')
export class ProjectPreviewEntity {
  @PrimaryColumn({ type: 'text' })
  project: string;

  /** The `ProjectPreview` as JSON, checked by `projectPreviewSchema` when read. */
  @Column({ type: 'text' })
  preview: string;
}
