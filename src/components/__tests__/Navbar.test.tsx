import { render, screen, fireEvent } from '@testing-library/react';
import Navbar from '../Navbar';

// Generic icon mock: Navbar uses icons not covered by the global lucide-react mock
jest.mock('lucide-react', () => {
  const React = jest.requireActual<typeof import('react')>('react');
  return new Proxy(
    {},
    {
      get: (_target, name) => {
        if (name === '__esModule') return true;
        const Icon = ({ className }: { className?: string }) =>
          React.createElement('svg', { 'data-testid': `${String(name)}-icon`, className });
        return Icon;
      },
    }
  );
});

jest.mock('../SearchBar', () => {
  return function SearchBar() {
    return <div data-testid="search-bar" />;
  };
});

const mockUseAuth = jest.fn();
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => mockUseAuth(),
}));

jest.mock('../AuthModal', () => {
  return function AuthModal({ isOpen, message }: { isOpen: boolean; message?: string }) {
    if (!isOpen) return null;
    return <div data-testid="auth-modal">{message}</div>;
  };
});

describe('Navbar', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('guest user', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: false, logout: jest.fn() });
    });

    it('shows the Add Recipe button alongside Login and Sign up', () => {
      render(<Navbar />);

      expect(screen.getByRole('link', { name: /add recipe/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /login/i })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: /sign up/i })).toBeInTheDocument();
    });

    it('prompts login instead of navigating when clicking Add Recipe', () => {
      render(<Navbar />);

      const addLink = screen.getByRole('link', { name: /add recipe/i });
      const clickEvent = new MouseEvent('click', { bubbles: true, cancelable: true });
      fireEvent(addLink, clickEvent);

      expect(clickEvent.defaultPrevented).toBe(true);
      expect(screen.getByTestId('auth-modal')).toHaveTextContent(/sign in to add your own recipe/i);
    });
  });

  describe('authenticated user', () => {
    beforeEach(() => {
      mockUseAuth.mockReturnValue({ isAuthenticated: true, isLoading: false, logout: jest.fn() });
    });

    it('shows Add Recipe linking to the create page and no login prompt', () => {
      render(<Navbar />);

      const addLink = screen.getByRole('link', { name: /add recipe/i });
      expect(addLink).toHaveAttribute('href', '/recipes/new');
      expect(screen.getByRole('button', { name: /logout/i })).toBeInTheDocument();
      expect(screen.queryByTestId('auth-modal')).not.toBeInTheDocument();
    });
  });

  it('hides Add Recipe while auth state is loading', () => {
    mockUseAuth.mockReturnValue({ isAuthenticated: false, isLoading: true, logout: jest.fn() });
    render(<Navbar />);

    expect(screen.queryByRole('link', { name: /add recipe/i })).not.toBeInTheDocument();
  });
});
