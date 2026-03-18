'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';

// ============================================================================
// TIPOS
// ============================================================================

interface User {
  id: string;
  email: string;
  name: string;
  role: 'admin' | 'operator' | 'viewer';
}

interface AuthContextType {
  user: User | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  hasPermission: (permission: string) => boolean;
}

// ============================================================================
// CONTEXTO DE AUTENTICACIÓN
// ============================================================================

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Rutas públicas que no requieren autenticación
const PUBLIC_ROUTES = ['/login', '/register', '/forgot-password'];

// ============================================================================
// PROVEEDOR DE AUTENTICACIÓN
// ============================================================================

export default function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const router = useRouter();
  const pathname = usePathname();

  // Verificar sesión al cargar
  useEffect(() => {
    checkAuth();
  }, []);

  // Proteger rutas
  useEffect(() => {
    if (!loading) {
      const isPublicRoute = PUBLIC_ROUTES.includes(pathname);
      
      if (!user && !isPublicRoute) {
        router.push('/login');
      }
      
      if (user && isPublicRoute) {
        router.push('/dashboard');
      }
    }
  }, [user, loading, pathname, router]);

  // Verificar autenticación
  const checkAuth = async () => {
    try {
      // En producción: verificar token con API
      const token = localStorage.getItem('auth_token');
      
      if (token) {
        // Simular verificación
        setUser({
          id: '1',
          email: 'admin@aureo.io',
          name: 'Admin User',
          role: 'admin',
        });
      }
    } catch (error) {
      console.error('Auth check failed:', error);
    } finally {
      setLoading(false);
    }
  };

  // Login
  const login = async (email: string, password: string) => {
    try {
      setLoading(true);
      // En producción: llamar a API de login
      console.log('Logging in with:', email, password);
      
      // Simular login exitoso
      const mockUser: User = {
        id: '1',
        email,
        name: 'Admin User',
        role: 'admin',
      };
      
      localStorage.setItem('auth_token', 'mock_token');
      setUser(mockUser);
      router.push('/dashboard');
    } catch (error) {
      console.error('Login failed:', error);
      throw error;
    } finally {
      setLoading(false);
    }
  };

  // Logout
  const logout = async () => {
    try {
      setLoading(true);
      // En producción: llamar a API de logout
      localStorage.removeItem('auth_token');
      setUser(null);
      router.push('/login');
    } catch (error) {
      console.error('Logout failed:', error);
    } finally {
      setLoading(false);
    }
  };

  // Verificar permisos
  const hasPermission = (permission: string) => {
    if (!user) return false;
    
    // Lógica de permisos basada en roles
    const permissions: Record<User['role'], string[]> = {
      admin: ['*'],
      operator: ['view_dashboard', 'place_bids', 'view_referrals'],
      viewer: ['view_dashboard'],
    };
    
    return permissions[user.role].includes('*') || permissions[user.role].includes(permission);
  };

  const value = {
    user,
    loading,
    login,
    logout,
    hasPermission,
  };

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

// ============================================================================
// HOOK PERSONALIZADO PARA USAR EL CONTEXTO
// ============================================================================

export function useAuth() {
  const context = useContext(AuthContext);
  
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  
  return context;
}
