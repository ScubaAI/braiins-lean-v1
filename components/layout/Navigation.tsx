'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { 
  Zap, 
  LayoutDashboard, 
  Settings, 
  Users, 
  BarChart3,
  Menu,
  X,
  LogOut,
  User,
  Bell,
  ChevronDown
} from 'lucide-react';

// ============================================================================
// TIPOS
// ============================================================================

interface NavItem {
  label: string;
  href: string;
  icon: React.ReactNode;
  badge?: number;
}

// ============================================================================
// COMPONENTE PRINCIPAL
// ============================================================================

export default function Navigation() {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const pathname = usePathname();

  // Items de navegación
  const navItems: NavItem[] = [
    {
      label: 'Dashboard',
      href: '/dashboard',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      label: 'Analytics',
      href: '/analytics',
      icon: <BarChart3 className="w-4 h-4" />,
      badge: 3,
    },
    {
      label: 'Referrals',
      href: '/referrals',
      icon: <Users className="w-4 h-4" />,
    },
    {
      label: 'Settings',
      href: '/settings',
      icon: <Settings className="w-4 h-4" />,
    },
  ];

  // Verificar si una ruta está activa
  const isActive = (href: string) => {
    if (href === '/dashboard' && pathname === '/dashboard') return true;
    if (href !== '/dashboard' && pathname.startsWith(href)) return true;
    return false;
  };

  return (
    <>
      {/* Overlay para menú móvil */}
      {isMobileMenuOpen && (
        <div 
          className="fixed inset-0 bg-black/50 backdrop-blur-sm z-40 lg:hidden"
          onClick={() => setIsMobileMenuOpen(false)}
        />
      )}

      {/* Barra de navegación superior */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-zinc-950/80 backdrop-blur-xl border-b border-zinc-800/50">
        <div className="px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16 lg:h-20">
            {/* Logo y marca */}
            <div className="flex items-center gap-4">
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="lg:hidden p-2 hover:bg-zinc-800 rounded-lg transition-colors"
                aria-label="Toggle menu"
              >
                {isMobileMenuOpen ? (
                  <X className="w-5 h-5 text-zinc-400" />
                ) : (
                  <Menu className="w-5 h-5 text-zinc-400" />
                )}
              </button>

              <Link href="/dashboard" className="flex items-center gap-2 group">
                <div className="relative">
                  <div className="absolute inset-0 bg-gradient-to-r from-amber-500 to-yellow-500 rounded-lg blur-lg opacity-50 group-hover:opacity-75 transition-opacity" />
                  <div className="relative p-2 bg-zinc-900 rounded-lg border border-zinc-800">
                    <Zap className="w-5 h-5 text-amber-500" />
                  </div>
                </div>
                <div className="hidden sm:block">
                  <span className="text-xl font-bold bg-gradient-to-r from-amber-500 to-yellow-500 text-transparent bg-clip-text">
                    Braiins-Lean
                  </span>
                  <span className="text-xs text-zinc-600 ml-2 font-mono">v1</span>
                </div>
              </Link>
            </div>

            {/* Navegación desktop */}
            <div className="hidden lg:flex items-center gap-1">
              {navItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-all ${
                    isActive(item.href)
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-white hover:bg-zinc-800/50'
                  }`}
                >
                  {item.icon}
                  {item.label}
                  {item.badge && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 bg-amber-500 rounded-full text-[10px] flex items-center justify-center text-black font-bold">
                      {item.badge}
                    </span>
                  )}
                </Link>
              ))}
            </div>

            {/* Acciones de usuario */}
            <div className="flex items-center gap-3">
              {/* Notificaciones */}
              <button className="relative p-2 hover:bg-zinc-800 rounded-lg transition-colors">
                <Bell className="w-5 h-5 text-zinc-400" />
                <span className="absolute top-1 right-1 w-2 h-2 bg-amber-500 rounded-full" />
              </button>

              {/* Perfil de usuario */}
              <div className="relative">
                <button
                  onClick={() => setIsProfileOpen(!isProfileOpen)}
                  className="flex items-center gap-3 p-2 hover:bg-zinc-800 rounded-lg transition-colors"
                >
                  <div className="w-8 h-8 bg-gradient-to-r from-amber-500 to-yellow-500 rounded-lg flex items-center justify-center">
                    <User className="w-4 h-4 text-black" />
                  </div>
                  <div className="hidden lg:block text-left">
                    <p className="text-sm font-medium">Admin User</p>
                    <p className="text-xs text-zinc-500">CEO Access</p>
                  </div>
                  <ChevronDown className="w-4 h-4 text-zinc-500 hidden lg:block" />
                </button>

                {/* Dropdown del perfil */}
                {isProfileOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl py-1 z-50">
                    <Link
                      href="/profile"
                      className="flex items-center gap-2 px-4 py-2 text-sm text-zinc-300 hover:bg-zinc-800 transition-colors"
                      onClick={() => setIsProfileOpen(false)}
                    >
                      <User className="w-4 h-4" />
                      Profile Settings
                    </Link>
                    <button
                      onClick={() => {
                        setIsProfileOpen(false);
                        // Aquí iría la lógica de logout
                      }}
                      className="flex items-center gap-2 px-4 py-2 text-sm text-red-500 hover:bg-zinc-800 w-full transition-colors"
                    >
                      <LogOut className="w-4 h-4" />
                      Sign Out
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </nav>

      {/* Menú móvil */}
      <div
        className={`fixed top-16 left-0 bottom-0 w-64 bg-zinc-950 border-r border-zinc-800 transform transition-transform duration-300 ease-in-out z-50 lg:hidden ${
          isMobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="p-4 space-y-1">
          {navItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors relative ${
                isActive(item.href)
                  ? 'bg-zinc-800 text-white'
                  : 'text-zinc-400 hover:text-white hover:bg-zinc-800'
              }`}
              onClick={() => setIsMobileMenuOpen(false)}
            >
              {item.icon}
              {item.label}
              {item.badge && (
                <span className="ml-auto bg-amber-500 text-black text-xs px-2 py-0.5 rounded-full">
                  {item.badge}
                </span>
              )}
            </Link>
          ))}
        </div>
      </div>
    </>
  );
}
