// @vitest-environment jsdom

import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import App from '../client/src/App.jsx';

describe('Client request board', () => {
  beforeEach(() => {
    localStorage.clear();
    window.history.replaceState({}, '', '/requests');
    window.scrollTo = vi.fn();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('stays calm on a failed first load and only reports errors after a refresh', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Network unavailable')));
    render(React.createElement(App));

    expect(await screen.findByText('No open requests yet')).toBeTruthy();
    expect(screen.queryByText('Could not load project requests. Please try again.')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /Refresh/i }));
    expect(
      await screen.findByText('Could not load project requests. Please try again.')
    ).toBeTruthy();
  });

  it('shows the active developer count and a sign-in action on public cards', async () => {
    const publicRequest = {
      id: 'crq_public',
      projectTitle: 'Bakery website',
      summary: 'A five-page bakery site with menu and contact form.',
      projectType: 'website',
      budget: '40000',
      timeline: '6 weeks',
      status: 'in_progress',
      clientName: 'Drek',
      activeDeveloperCount: 2,
      createdAt: new Date().toISOString()
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url) => {
        if (String(url).includes('/api/client-requests'))
          return { ok: true, json: async () => ({ requests: [publicRequest] }) };
        return { ok: true, json: async () => ({}) };
      })
    );
    render(React.createElement(App));

    expect(await screen.findByText('Bakery website')).toBeTruthy();
    expect(await screen.findByText(/2 developers active/i)).toBeTruthy();
    expect(await screen.findByText(/Developer\? Sign in to work on this/i)).toBeTruthy();
  });
});
