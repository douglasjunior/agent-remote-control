import { render, screen } from '@testing-library/react';

import { initializeI18n } from '../../i18n/i18n.js';

import { Dialog, DialogContent, DialogFooter } from './dialog.js';
import { Sheet, SheetContent } from './sheet.js';


describe('vendored dialog and sheet', () => {
  it.each([
    ['en', 'Close'],
    ['pt', 'Fechar'],
    ['es', 'Cerrar'],
  ] as const)('should name the close buttons in %s', (language, close) => {
    initializeI18n(language);
    render(
      <Dialog open>
        <DialogContent>
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>,
    );

    expect(screen.getAllByRole('button', { name: close })).toHaveLength(2);
  });

  it('should name the close button of a sheet in the language of the interface', () => {
    initializeI18n('pt');
    render(<Sheet open><SheetContent>content</SheetContent></Sheet>);

    expect(screen.getByRole('button', { name: 'Fechar' })).toBeInTheDocument();
  });
});
