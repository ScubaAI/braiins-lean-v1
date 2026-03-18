'use client';

import { useState, useEffect } from 'react';
import { stateService, SystemState } from '@/lib/services/state.service';

/**
 * Hook personalizado para usar el estado en componentes React
 * 
 * @example
 * ```tsx
 * function ExposureDisplay() {
 *   const { state, loading, error, refresh } = useSystemState();
 *   
 *   if (loading) return <div>Loading...</div>;
 *   if (error) return <div>Error: {error.message}</div>;
 *   
 *   return <div>Exposure: {state?.exposure} BTC</div>;
 * }
 * ```
 */
export function useSystemState() {
  const [state, setState] = useState<SystemState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchState = async () => {
    try {
      setLoading(true);
      const data = await stateService.getState();
      setState(data);
      setError(null);
    } catch (err: any) {
      setError(err as Error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchState();

    // Polling opcional cada 30 segundos para dashboard en tiempo real
    const interval = setInterval(fetchState, 30000);
    return () => clearInterval(interval);
  }, []);

  return { 
    state, 
    loading, 
    error, 
    refresh: fetchState 
  };
}
