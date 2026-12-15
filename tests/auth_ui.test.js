// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../client/src/App.jsx';

describe('Protected client routes', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/workspace');
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('redirects an unsigned visitor from the analyzer to sign-in', async () => {
    render(React.createElement(App));

    expect(await screen.findByRole('heading', { name: 'Sign in to BriefReady' })).toBeTruthy();
    expect(window.location.pathname).toBe('/signin');
  });
  it('keeps a stored session on temporary failure and retries verification', async () => {
    localStorage.setItem('briefready_auth_token_v1', 'saved-session');
    const fetchMock = vi.fn()
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce({ ok: false, status: 401 });
    vi.stubGlobal('fetch', fetchMock);
    render(React.createElement(App));

    expect(await screen.findByRole('heading', { name: 'Couldn’t check your session' })).toBeTruthy();
    expect(localStorage.getItem('briefready_auth_token_v1')).toBe('saved-session');
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Sign in to BriefReady' })).toBeTruthy();
    expect(localStorage.getItem('briefready_auth_token_v1')).toBeNull();
  });

});
