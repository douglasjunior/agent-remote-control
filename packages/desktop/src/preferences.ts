import { SUPPORTED_LANGUAGES } from '@agent-remote-control/protocol/ui-language';
import { z } from 'zod';


const preferencesSchema = z.object({
  projectsFolder: z.string().min(1).optional(),
  /** Whether the app opens when the person signs in to the computer. */
  startAtLogin: z.boolean().default(false),
  /** Whether the notice that closing the window leaves ARC in the tray was shown (Linux). */
  trayNoticeShown: z.boolean().default(false),
  /** The language the person chose for the interface; absent while the system's language applies. */
  language: z.enum(SUPPORTED_LANGUAGES).optional().catch(undefined),
  /** The port the server was given last, which the next start tries first. */
  serverPort: z.number().int().min(1).max(65_535).optional().catch(undefined),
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
