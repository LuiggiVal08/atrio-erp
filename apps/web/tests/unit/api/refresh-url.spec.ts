import axios from 'axios';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { refreshAccessToken } from '@/shared/lib/api/client';

describe('refreshAccessToken', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it('posts to the relative /api/v1/auth/refresh URL by default', async () => {
    vi.stubEnv('VITE_API_URL', '');
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'new-token' } });

    await expect(refreshAccessToken()).resolves.toBe('new-token');
    expect(post).toHaveBeenCalledWith(
      '/api/v1/auth/refresh',
      null,
      expect.objectContaining({ withCredentials: true, timeout: 10000 }),
    );
  });

  it('posts to the absolute VITE_API_URL when configured', async () => {
    vi.stubEnv('VITE_API_URL', 'https://api.example.com/api/v1/');
    const post = vi.spyOn(axios, 'post').mockResolvedValue({ data: { accessToken: 'new-token' } });

    await expect(refreshAccessToken()).resolves.toBe('new-token');
    expect(post).toHaveBeenCalledWith(
      'https://api.example.com/api/v1/auth/refresh',
      null,
      expect.objectContaining({ withCredentials: true }),
    );
  });
});
