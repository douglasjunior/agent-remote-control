import { render, screen } from '@testing-library/react';

import { initializeI18n } from '../../i18n/i18n.js';

import { WaitingLine } from './waiting-line.js';


describe('feed texts', () => {
  it('should read in Portuguese', () => {
    initializeI18n('pt');

    render(<WaitingLine questions={[{ id: 'q', askerRole: 'DEVELOPER' } as never]} onGo={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Ir para a pergunta' })).toBeInTheDocument();
  });

  it('should read in Spanish', () => {
    initializeI18n('es');

    render(<WaitingLine questions={[{ id: 'q', askerRole: 'DEVELOPER' } as never]} onGo={() => undefined} />);

    expect(screen.getByRole('button', { name: 'Ir a la pregunta' })).toBeInTheDocument();
  });
});
