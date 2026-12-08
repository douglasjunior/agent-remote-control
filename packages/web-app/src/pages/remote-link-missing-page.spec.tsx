import { render, screen } from '@testing-library/react';

import { RemoteLinkMissingPage } from './remote-link-missing-page.js';


describe('RemoteLinkMissingPage', () => {
  it('should say where the link of a computer comes from', () => {
    render(<RemoteLinkMissingPage />);

    expect(screen.getByText('Open your server\'s link')).toBeInTheDocument();
    expect(screen.getByText(/choose "Open on another device" in ARC/)).toBeInTheDocument();
  });
});
