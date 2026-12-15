/// <reference types="vitest/globals" />
// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuthModal from './AuthModal';
import { I18nProvider } from '../i18n/I18nContext';

describe('AuthModal password recovery', () => {
  const mockFetch = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('localStorage', {
      getItem: vi.fn(() => null),
      setItem: vi.fn(),
    });
  });

  afterEach(() => {
    mockFetch.mockReset();
    vi.unstubAllGlobals();
  });

  const renderModal = (passwordResetToken?: string) =>
    render(
      <I18nProvider>
        <AuthModal
          onSuccess={vi.fn()}
          onClose={vi.fn()}
          pendingProductName={null}
          passwordResetToken={passwordResetToken}
          language="en"
        />
      </I18nProvider>
    );

  it('requests a recovery email for the submitted email address', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { requestPasswordReset: true } }),
    });

    renderModal();
    fireEvent.click(
      await screen.findByRole('button', { name: 'Forgot password?' })
    );
    fireEvent.change(screen.getByPlaceholderText('Email'), {
      target: { value: 'customer@example.com' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: 'Send recovery email' })
    );

    expect(
      await screen.findByText(
        'If an account exists for this email, a recovery link has been sent.'
      )
    ).toBeInTheDocument();
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toMatchObject({
      variables: { email: 'customer@example.com', lang: 'en' },
    });
  });

  it('submits the temporary token and new password', async () => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockResolvedValue({
      json: async () => ({ data: { resetPassword: true } }),
    });

    renderModal('temporary-token');
    expect(
      await screen.findByRole('heading', { name: 'Create a new password' })
    ).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText('New password'), {
      target: { value: 'new-password-123' },
    });
    fireEvent.change(screen.getByPlaceholderText('Confirm password'), {
      target: { value: 'new-password-123' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Save new password' }));

    expect(
      await screen.findByText(
        'Your password has been changed. You can now log in.'
      )
    ).toBeInTheDocument();
    expect(JSON.parse(mockFetch.mock.calls[0][1].body)).toMatchObject({
      variables: { token: 'temporary-token', password: 'new-password-123' },
    });
  });
});
