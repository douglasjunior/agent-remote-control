import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';

import { initializeI18n } from '../../i18n/i18n.js';

import { SquadList } from './squad-list.js';


describe('SquadList in another language', () => {
  it.each([
    ['pt', /Nenhum squad ainda/],
    ['es', /Aún no hay ningún squad/],
  ] as const)('should write the empty state in %s', (language, text) => {
    initializeI18n(language);

    render(<MemoryRouter><SquadList squads={[]} /></MemoryRouter>);

    expect(screen.getByText(text)).toBeInTheDocument();
  });
});
