/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import MLStringEditor, { ViewModeCode } from './mlstring';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  Reflect.deleteProperty(navigator, 'clipboard');
});

describe('MLStringEditor JSON clipboard controls', () => {
  it('copies the current IMLString as JSON', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText, readText: vi.fn() },
    });
    const value = { default: 'Hello', ts: { ru: 'Привет' } };
    render(<MLStringEditor defaultValue={value} />);

    fireEvent.click(screen.getByText('📤'));

    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(JSON.stringify(value))
    );
  });

  it('loads a valid IMLString from JSON and calls onChange', async () => {
    const value = { default: 'Updated', ts: { sr: 'Izmenjeno' } };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(),
        readText: vi.fn().mockResolvedValue(JSON.stringify(value)),
      },
    });
    const onChange = vi.fn();
    render(
      <MLStringEditor
        defaultValue="Old"
        viewMode={ViewModeCode.normal}
        onChange={onChange}
      />
    );

    fireEvent.click(screen.getByText('📥' ));

    await waitFor(() => {
      expect(screen.getAllByRole('textbox')[0]).toHaveValue('Updated');
      expect(onChange).toHaveBeenCalledWith(value);
    });
    expect(screen.getAllByRole('textbox')[1]).toHaveValue('Izmenjeno');
  });

  it('updates the compact editor value after pasting', async () => {
    const value = { default: 'Compact update', ts: { ru: 'Обновлено' } };
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(),
        readText: vi.fn().mockResolvedValue(JSON.stringify(value)),
      },
    });
    const onChange = vi.fn();
    render(<MLStringEditor defaultValue="Old" onChange={onChange} />);

    fireEvent.click(screen.getByText('📥'));

    await waitFor(() => {
      expect(screen.getByRole('textbox')).toHaveValue('Compact update');
      expect(onChange).toHaveBeenCalledWith(value);
    });
  });

  it('rejects clipboard JSON that is not an IMLString', async () => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        writeText: vi.fn(),
        readText: vi.fn().mockResolvedValue('{"default": 1, "ts": {}}'),
      },
    });
    const onChange = vi.fn();
    render(<MLStringEditor defaultValue="Old" onChange={onChange} />);

    fireEvent.click(screen.getByText('📥' ));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Clipboard JSON is not a valid IMLString.'
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
