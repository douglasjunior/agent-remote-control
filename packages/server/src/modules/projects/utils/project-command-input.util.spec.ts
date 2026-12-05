import { outputDirInputSchema, projectCommandInputSchema, workingDirInputSchema } from './project-command-input.util.js';


describe('project command input schemas', () => {
  it('should trim a command and refuse a blank or oversized one', () => {
    expect(projectCommandInputSchema.parse('  pnpm dev  ')).toBe('pnpm dev');
    expect(projectCommandInputSchema.safeParse('   ').success).toBe(false);
    expect(projectCommandInputSchema.safeParse('x'.repeat(501)).success).toBe(false);
  });

  it.each([
    ['output', outputDirInputSchema],
    ['working', workingDirInputSchema],
  ])('should accept a %s folder inside the project and refuse one outside it', (_name, schema) => {
    expect(schema.parse(' apps/web ')).toBe('apps/web');
    expect(schema.safeParse('../web').success).toBe(false);
    expect(schema.safeParse('apps\\..\\web').success).toBe(false);
    expect(schema.safeParse('/etc').success).toBe(false);
    expect(schema.safeParse('').success).toBe(false);
  });
});
