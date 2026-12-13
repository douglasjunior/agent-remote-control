import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PreviewLog } from './preview-log.js';


describe('PreviewLog', () => {
  it('should stop following new lines once the reader scrolls up, and jump back to the end on demand', async () => {
    const user = userEvent.setup();
    render(<PreviewLog name="api" output={{ lines: ['one', 'two'], cut: false, refusal: null }} />);
    const log = screen.getByRole('log', { name: 'Log of api' });
    Object.defineProperty(log, 'scrollHeight', { configurable: true, value: 500 });
    Object.defineProperty(log, 'clientHeight', { configurable: true, value: 100 });

    log.scrollTop = 0;
    fireEvent.scroll(log);
    await user.click(screen.getByRole('button', { name: 'Jump to the latest output' }));

    expect(log.scrollTop).toBe(500);
    expect(screen.queryByRole('button', { name: 'Jump to the latest output' })).not.toBeInTheDocument();
  });

  it('should follow again an output that starts over', () => {
    const { rerender } = render(<PreviewLog name="api" output={{ lines: ['one'], cut: false, refusal: null }} />);
    const scrolled = screen.getByRole('log', { name: 'Log of api' });
    Object.defineProperty(scrolled, 'scrollHeight', { configurable: true, value: 500 });
    Object.defineProperty(scrolled, 'clientHeight', { configurable: true, value: 100 });
    fireEvent.scroll(scrolled);
    expect(screen.getByRole('button', { name: 'Jump to the latest output' })).toBeInTheDocument();

    rerender(<PreviewLog name="api" output={{ lines: [], cut: false, refusal: null }} />);
    rerender(<PreviewLog name="api" output={{ lines: ['fresh'], cut: false, refusal: null }} />);

    expect(screen.queryByRole('button', { name: 'Jump to the latest output' })).not.toBeInTheDocument();
  });

  it('should say why the server gave no output instead of saying there is none yet', () => {
    render(<PreviewLog name="api" output={{ lines: [], cut: false, refusal: 'At most 4 outputs can be read at once' }} />);

    expect(screen.getByRole('alert')).toHaveTextContent('At most 4 outputs can be read at once');
    expect(screen.queryByText('No output yet.')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Copy the log' })).not.toBeInTheDocument();
  });
});
