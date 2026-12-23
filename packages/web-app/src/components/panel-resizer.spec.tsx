import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { PanelResizer } from './panel-resizer.js';


const placement = { width: 400, min: 320, max: 500 };

function renderResizer(edge: 'left' | 'right') {
  const onResize = rs.fn();
  render(<PanelResizer edge={edge} label="Resize" controls="panel" placement={placement} onResize={onResize} />);
  return { onResize, divider: screen.getByRole('separator', { name: 'Resize' }) };
}

const press = (divider: HTMLElement, button = 0) => fireEvent.pointerDown(divider, { button, pointerId: 7, clientX: 100 });
const moveTo = (divider: HTMLElement, clientX: number) => fireEvent.pointerMove(divider, { pointerId: 7, clientX });

describe('PanelResizer', () => {
  afterEach(() => {
    rs.restoreAllMocks();
  });

  it('should be a focusable vertical separator carrying the width and its limits', () => {
    const { divider } = renderResizer('left');

    expect(divider).toHaveAttribute('aria-orientation', 'vertical');
    expect(divider).toHaveAttribute('aria-controls', 'panel');
    expect(divider).toHaveAttribute('aria-valuenow', '400');
    expect(divider).toHaveAttribute('aria-valuemin', '320');
    expect(divider).toHaveAttribute('aria-valuemax', '500');
    expect(divider).toHaveAttribute('tabindex', '0');
  });

  it.each([['right', 130, 430], ['left', 130, 370], ['right', 70, 370], ['left', 70, 430]] as const)('should resize a panel by its %s edge when dragged to %i px', (edge, clientX, width) => {
    const capture = rs.spyOn(Element.prototype, 'setPointerCapture');
    const { divider, onResize } = renderResizer(edge);

    press(divider);
    moveTo(divider, clientX);

    expect(capture).toHaveBeenCalledWith(7);
    expect(onResize).toHaveBeenLastCalledWith(width);
  });

  it.each([[1000, 500], [-1000, 320]])('should stop a drag to %i px at the limit', (clientX, width) => {
    const { divider, onResize } = renderResizer('right');

    press(divider);
    moveTo(divider, clientX);

    expect(onResize).toHaveBeenLastCalledWith(width);
  });

  it('should drag with the primary button only', () => {
    const { divider, onResize } = renderResizer('right');

    moveTo(divider, 130);
    press(divider, 2);
    moveTo(divider, 130);

    expect(onResize).not.toHaveBeenCalled();
  });

  it('should end the drag when the capture of the pointer is lost', () => {
    const { divider, onResize } = renderResizer('right');
    press(divider);

    fireEvent.lostPointerCapture(divider, { pointerId: 7 });
    moveTo(divider, 130);

    expect(onResize).not.toHaveBeenCalled();
  });

  it.each([['right', '{ArrowRight}', 416], ['right', '{ArrowLeft}', 384], ['left', '{ArrowRight}', 384], ['left', '{ArrowLeft}', 416]] as const)('should move the divider on the %s edge with %s', async (edge, key, width) => {
    const user = userEvent.setup();
    const { divider, onResize } = renderResizer(edge);
    divider.focus();

    await user.keyboard(key);

    expect(onResize).toHaveBeenCalledExactlyOnceWith(width);
  });

  it('should ignore other keys', async () => {
    const user = userEvent.setup();
    const { divider, onResize } = renderResizer('left');
    divider.focus();

    await user.keyboard('{ArrowUp}{Enter}a');

    expect(onResize).not.toHaveBeenCalled();
  });

  it('should ask for the default width on a double click', async () => {
    const user = userEvent.setup();
    const { divider, onResize } = renderResizer('left');

    await user.dblClick(divider);

    expect(onResize).toHaveBeenLastCalledWith(null);
  });
});
