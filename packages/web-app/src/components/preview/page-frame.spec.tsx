import { render, screen } from '@testing-library/react';
import { createRef } from 'react';

import { PageFrame } from './page-frame.js';


describe('PageFrame', () => {
  it('should load the address it was mounted with in a sandboxed frame, even when given another', () => {
    const frame = createRef<HTMLIFrameElement>();
    const { rerender } = render(<PageFrame frame={frame} address="about:blank#first" label="shop · web" />);

    rerender(<PageFrame frame={frame} address="about:blank#second" label="shop · web" />);

    const shown = screen.getByTitle('Preview of shop · web');
    expect(shown).toHaveAttribute('src', 'about:blank#first');
    expect(shown).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups');
    expect(frame.current).toBe(shown);
  });
});
