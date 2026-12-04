import { Column, Entity, PrimaryColumn } from 'typeorm';


/** The commands that run a project, one row per project folder of the workspace. */
@Entity('project_settings')
export class ProjectSettingsEntity {
  @PrimaryColumn({ type: 'text' })
  project: string;

  @Column({ name: 'setup_command', type: 'text', nullable: true })
  setupCommand: string | null;

  @Column({ name: 'dev_command', type: 'text', nullable: true })
  devCommand: string | null;

  @Column({ name: 'build_command', type: 'text', nullable: true })
  buildCommand: string | null;

  @Column({ name: 'output_dir', type: 'text', nullable: true })
  outputDir: string | null;

  @Column({ name: 'working_dir', type: 'text', nullable: true })
  workingDir: string | null;

  @Column({ name: 'recorded_by', type: 'text', nullable: true })
  recordedBy: string | null;

  @Column({ name: 'preview_port', type: 'integer', nullable: true })
  previewPort: number | null;
}
