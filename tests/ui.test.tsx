// @vitest-environment jsdom
import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { CheckButton, Field, Modal, Progress } from '../src/renderer/components';
afterEach(cleanup);
describe('accessible interface primitives', () => {
  it('associates a label with a select, excluding option content from its name', () => {
    render(
      <Field label="Linked goal">
        <select defaultValue="none">
          <option value="none">No linked goal</option>
          <option>Read books</option>
        </select>
      </Field>,
    );
    expect(screen.getByLabelText('Linked goal', { exact: true })).toHaveRole('combobox');
  });
  it('reports completion state and invokes the checkbox action', () => {
    const click = vi.fn();
    render(<CheckButton checked onClick={click} label="Complete reading" />);
    const control = screen.getByRole('button', { name: 'Complete reading' });
    expect(control).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(control);
    expect(click).toHaveBeenCalledOnce();
  });
  it('reports progress numerically for assistive technology', () => {
    render(<Progress value={75} />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '75');
  });
  it('closes on Escape and returns focus to the previous control', () => {
    const close = vi.fn();
    const previous = document.createElement('button');
    document.body.appendChild(previous);
    previous.focus();
    const view = render(
      <Modal title="Add a task" onClose={close}>
        <input aria-label="Task title" />
      </Modal>,
    );
    expect(screen.getByRole('dialog', { name: 'Add a task' })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(close).toHaveBeenCalledOnce();
    view.unmount();
    expect(document.activeElement).toBe(previous);
    previous.remove();
  });
  it('does not steal input focus on parent rerenders', () => {
    const view = render(
      <Modal title="Task" onClose={() => {}}>
        <input aria-label="Task title" />
      </Modal>,
    );
    screen.getByRole('textbox').focus();
    view.rerender(
      <Modal title="Task" onClose={() => {}}>
        <input aria-label="Task title" />
      </Modal>,
    );
    expect(document.activeElement).toBe(screen.getByRole('textbox'));
  });
});
