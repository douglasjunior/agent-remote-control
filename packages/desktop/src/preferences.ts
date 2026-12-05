import { z } from 'zod';


const preferencesSchema = z.object({
  port: z.number().int().min(1).max(65_535).optional(),
  projectsFolder: z.string().min(1).optional(),
  lanAccess: z.boolean().default(false),
  /** Whether updates include pre-releases. */
  prereleases: z.boolean().default(false),
});

export type DesktopPreferences = z.infer<typeof preferencesSchema>;

export interface IPreferencesFile {
  read(): string | undefined;
  write(text: string): void;
}

/** The choices of the person that the app keeps between launches, as JSON in the user data folder. */
export class Preferences {
  private current: DesktopPreferences;

  constructor(private readonly file: IPreferencesFile) {
    this.current = this.load();
  }

  get(): DesktopPreferences {
    return this.current;
  }

  update(changes: Partial<DesktopPreferences>): void {
    this.current = { ...this.current, ...changes };
    this.file.write(`${JSON.stringify(this.current, null, 2)}\n`);
  }

  private load(): DesktopPreferences {
    const text = this.file.read();
    if (text === undefined) {
      return preferencesSchema.parse({});
    }
    try {
      const parsed = preferencesSchema.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : preferencesSchema.parse({});
    } catch {
      return preferencesSchema.parse({});
    }
  }
}
