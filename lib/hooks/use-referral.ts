'use client';

import { AureoReferral } from '@/lib/services/aureo.service';

/**
 * Hook personalizado para usar el servicio de referidos en componentes React
 */
export const useReferral = () => {
  return {
    generateLink: AureoReferral.generateLink,
    trackReferral: AureoReferral.trackReferral,
    getStats: AureoReferral.getReferralStats,
    verifyLink: AureoReferral.verifyReferralLink
  };
};
