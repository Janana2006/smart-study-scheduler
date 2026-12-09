import { api, tokenStorage } from './apiClient';
import type { User } from '../types';

interface AuthResponse {
  user: User;
  token: string;
}

export const authApi = {
  async register(payload: { name: string; email: string; password: string; password_confirmation: string }): Promise<User> {
    const { data } = await api.post<AuthResponse>('/register', payload);
    tokenStorage.set(data.token);
    return data.user;
  },
  async login(payload: { email: string; password: string }): Promise<User> {
    const { data } = await api.post<AuthResponse>('/login', payload);
    tokenStorage.set(data.token);
    return data.user;
  },
  async logout(): Promise<void> {
    try {
      await api.post('/logout');
    } finally {
      tokenStorage.clear();
    }
  },
  async me(): Promise<User> {
    const { data } = await api.get<User>('/user');
    return data;
  },
};
