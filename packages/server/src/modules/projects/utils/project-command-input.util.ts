import { z } from 'zod';


const MAX_COMMAND_LENGTH = 500;
const MAX_FOLDER_LENGTH = 200;

function isInsideProject(path: string): boolean {
  return !path.startsWith('/') && !path.split(/[\\/]/).includes('..');
}

/** A command an agent records for a project: a setup, dev or build command. */
export const projectCommandInputSchema = z.string().trim().min(1).max(MAX_COMMAND_LENGTH);

/** A folder inside the project, relative to it, where a build writes the files the preview serves. */
export const outputDirInputSchema = z.string().trim().min(1).max(MAX_FOLDER_LENGTH)
  .refine(isInsideProject, 'The output folder must be inside the project');

/** A subfolder inside the project, relative to it, where the project's commands run. */
export const workingDirInputSchema = z.string().trim().min(1).max(MAX_FOLDER_LENGTH)
  .refine(isInsideProject, 'The working folder must be inside the project');
