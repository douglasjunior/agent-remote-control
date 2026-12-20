import { Column, Entity, PrimaryColumn } from 'typeorm';


/** One environment variable of a service of a project's preview. Keys compare ignoring case and keep their first spelling. */
@Entity('project_service_variable')
export class ProjectServiceVariableEntity {
  @PrimaryColumn({ type: 'text' })
  project: string;

  @PrimaryColumn({ type: 'text' })
  service: string;

  @PrimaryColumn({ type: 'text', collation: 'NOCASE' })
  key: string;

  @Column({ type: 'text' })
  value: string;
}
