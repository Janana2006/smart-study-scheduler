import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '../pages/LoginPage';
import RegisterPage from '../pages/RegisterPage';
import { renderPage } from '../test/utils';

const login = vi.fn();
const register = vi.fn();
vi.mock('../hooks/useAuth', () => ({
  useAuth: () => ({ user: null, loading: false, login, register, logout: vi.fn() }),
}));

beforeEach(() => vi.clearAllMocks());

describe('Login form', () => {
  it('validates required fields and does not call the API', () => {
    renderPage(<LoginPage />);
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password is required')).toBeInTheDocument();
    expect(login).not.toHaveBeenCalled();
  });

  it('rejects a malformed email', () => {
    renderPage(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'nope' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(screen.getByText('Enter a valid email address')).toBeInTheDocument();
  });

  it('shows server validation errors', async () => {
    login.mockRejectedValue({ status: 422, message: 'Invalid', errors: { email: ['These credentials do not match our records.'] } });
    renderPage(<LoginPage />);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'a@b.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
    fireEvent.click(screen.getByRole('button', { name: /log in/i }));
    expect(await screen.findByText('These credentials do not match our records.')).toBeInTheDocument();
  });
});

describe('Register form', () => {
  it('validates all fields', () => {
    renderPage(<RegisterPage />);
    fireEvent.click(screen.getByRole('button', { name: /register/i }));
    expect(screen.getByText('Name is required')).toBeInTheDocument();
    expect(screen.getByText('Email is required')).toBeInTheDocument();
    expect(screen.getByText('Password must be at least 8 characters')).toBeInTheDocument();
    expect(register).not.toHaveBeenCalled();
  });

  it('requires matching passwords', () => {
    renderPage(<RegisterPage />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Nimal' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'n@x.co' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'password123' } });
    fireEvent.change(screen.getByLabelText('Confirm password'), { target: { value: 'different1' } });
    fireEvent.click(screen.getByRole('button', { name: /register/i }));
    expect(screen.getByText('Passwords do not match')).toBeInTheDocument();
  });
});
