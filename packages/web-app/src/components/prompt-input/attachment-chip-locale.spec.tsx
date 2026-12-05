import { render, screen } from '@testing-library/react';

import { initializeI18n } from '../../i18n/i18n.js';

import { AttachmentChip } from './attachment-chip.js';


describe('AttachmentChip language', () => {
  it('should name the remove button in Brazilian Portuguese', () => {
    initializeI18n('pt');

    render(<AttachmentChip name="plan.md" onRemove={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Remover plan.md' })).toBeInTheDocument();
  });

  it('should name the remove button in Spanish', () => {
    initializeI18n('es');

    render(<AttachmentChip name="plan.md" onRemove={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Quitar plan.md' })).toBeInTheDocument();
  });
});
