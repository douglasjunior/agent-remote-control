import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';


describe('ListPreviewChoicesUseCase', () => {
  it('should answer the previews chosen in the conversation by project, and nothing for another conversation', async () => {
    const kit = createPreviewKit();
    await kit.choices.save(PREVIEW_CONVERSATION, 'shop', 'admin');
    await kit.choices.save(PREVIEW_CONVERSATION, 'notes', 'site');
    await kit.choices.save('web-2', 'shop', 'store');

    await expect(kit.listChoices.execute(PREVIEW_CONVERSATION)).resolves.toEqual({ shop: 'admin', notes: 'site' });
    await expect(kit.listChoices.execute('web-3')).resolves.toEqual({});
  });
});
