import axios, { AxiosError } from 'axios';
import type { ApiError } from '../types';

const TOKEN_KEY = 'examtrack_token';

/** Only the Sanctum access token is persisted. No application data is ever stored in the browser. */
export const tokenStorage = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (token: string) => localStorage.setItem(TOKEN_KEY, token),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export const UNAUTHORIZED_EVENT = 'examtrack:unauthorized';

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL ?? 'http://localhost:8000/api',
  headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
});

api.interceptors.request.use((config) => {
  const token = tokenStorage.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ message?: string; errors?: Record<string, string[]> } & Record<string, unknown>>) => {
    const status = error.response?.status ?? 0;

    if (status === 401 && tokenStorage.get()) {
      tokenStorage.clear();
      window.dispatchEvent(new Event(UNAUTHORIZED_EVENT));
    }

    const apiError: ApiError = {
      status,
      message: error.response
        ? error.response.data?.message ?? 'Something went wrong. Please try again.'
        : 'Cannot reach the server. Check your connection and try again.',
      errors: error.response?.data?.errors ?? {},
      data: error.response?.data as Record<string, unknown> | undefined,
    };
    return Promise.reject(apiError);
  },
);
