import { kv } from '@vercel/kv';
import { stateService } from './state.service';
import crypto from 'crypto';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Interfaz para los datos de referido que nos proporcionará Aureo
 */
export interface ReferralData {
  /** Identificador único del referrer */
  referrer: string;
  /** Total de comisiones acumuladas */
  totalCommissions: number;
  /** Número total de referidos */
  referralCount: number;
  /** Link único de referido */
  referralLink: string;
  /** Email del referrer (opcional) */
  email?: string;
  /** Nivel del referrer (bronze, silver, gold, platinum) */
  tier?: ReferralTier;
}

/**
 * Niveles de referidos basados en rendimiento
 */
export type ReferralTier = 'bronze' | 'silver' | 'gold' | 'platinum';

/**
 * Configuración de comisiones por nivel
 */
interface TierConfig {
  rate: number;
  minReferrals: number;
  minVolume: number;
  benefits: string[];
}

/**
 * Evento de referido para tracking
 */
interface ReferralEvent {
  id: string;
  referrer: string;
  referredUser: string;
  amount: number;
  commission: number;
  timestamp: Date;
  status: 'pending' | 'paid' | 'cancelled';
}

/**
 * Respuesta de la API de Aureo
 */
interface AureoApiResponse {
  success: boolean;
  data?: any;
  error?: string;
  timestamp: string;
}

// ============================================================================
// CONFIGURACIÓN DE NIVELES
// ============================================================================

const TIER_CONFIG: Record<ReferralTier, TierConfig> = {
  bronze: {
    rate: 0.50, // 50%
    minReferrals: 0,
    minVolume: 0,
    benefits: ['Standard commission rate', 'Basic analytics']
  },
  silver: {
    rate: 0.55, // 55%
    minReferrals: 5,
    minVolume: 10, // BTC
    benefits: ['5% bonus commission', 'Priority support', 'Advanced analytics']
  },
  gold: {
    rate: 0.60, // 60%
    minReferrals: 20,
    minVolume: 50, // BTC
    benefits: ['10% bonus commission', 'API access', 'Dedicated account manager']
  },
  platinum: {
    rate: 0.65, // 65%
    minReferrals: 50,
    minVolume: 200, // BTC
    benefits: ['15% bonus commission', 'Custom integration', 'Revenue share meetings']
  }
};

// ============================================================================
// SERVICIO PRINCIPAL DE REFERIDOS
// ============================================================================

/**
 * Servicio de gestión de referidos para integración con Aureo
 * 
 * @remarks
 * Este servicio maneja toda la lógica de referidos incluyendo:
 * - Generación de links únicos
 * - Tracking de conversiones
 * - Cálculo de comisiones por niveles
 * - Webhooks para integración con Aureo
 * - Verificación de firmas HMAC
 */
export class AureoReferral {
  private static commissionRate = 0.5; // 50% base commission
  private static readonly KV_PREFIX = 'referral:';
  private static readonly EVENT_PREFIX = 'ref-event:';

  // ==========================================================================
  // MÉTODOS PÚBLICOS
  // ==========================================================================

  /**
   * Genera un link único de referido para un usuario
   * @param referrer - Identificador del referrer
   * @param tier - Nivel del referrer (opcional)
   * @returns URL completa con parámetro de referido
   * 
   * @example
   * ```ts
   * const link = AureoReferral.generateLink('john_doe', 'gold');
   * // https://braiins-lean.aureo.io/?ref=john_doe&tier=gold&sig=abc123
   * ```
   */
  static generateLink(referrer: string, tier: ReferralTier = 'bronze'): string {
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://braiins-lean.aureo.io';

    // Generar timestamp para evitar caching
    const timestamp = Date.now();

    // Crear firma simple para validación
    const signature = this.generateSignature(referrer, timestamp);

    // Construir URL con parámetros
    const params = new URLSearchParams({
      ref: referrer,
      tier: tier,
      ts: timestamp.toString(),
      sig: signature
    });

    return `${baseUrl}/?${params.toString()}`;
  }

  /**
   * Trackea un referido exitoso
   * @param referrer - Identificador del referrer
   * @param amount - Monto de la transacción
   * @param referredUser - Identificador del usuario referido
   * @returns Comisión calculada
   * 
   * @throws Error si no se puede trackear el referido
   */
  static async trackReferral(
    referrer: string,
    amount: number,
    referredUser: string
  ): Promise<{ commission: number; tier: ReferralTier }> {
    try {
      // Validar parámetros
      if (!referrer || !amount || !referredUser) {
        throw new Error('Missing required parameters for referral tracking');
      }

      // Obtener nivel del referrer
      const tier = await this.getReferrerTier(referrer);

      // Calcular comisión según nivel
      const commissionRate = TIER_CONFIG[tier].rate;
      const commission = amount * commissionRate;

      // Crear evento de referido
      const event: ReferralEvent = {
        id: crypto.randomUUID(),
        referrer,
        referredUser,
        amount,
        commission,
        timestamp: new Date(),
        status: 'pending'
      };

      // Guardar evento en KV
      await this.saveReferralEvent(event);

      // Notificar a Aureo via webhook
      await this.notifyAureo(event);

      // Actualizar estado del sistema
      const state = await stateService.getState();
      await stateService.updateState({
        totalProfit: state.totalProfit + amount
      });

      // Registrar en logs
      console.log(`[Referral Tracked] ${referrer} referred ${referredUser} for ${amount} BTC`);
      console.log(this.getReferralNote(amount, tier));

      return { commission, tier };

    } catch (error: any) {
      console.error('Error tracking referral:', error);
      throw new Error(`Failed to track referral: ${error?.message || 'Unknown error'}`);
    }
  }

  /**
   * Obtiene estadísticas de referidos para un usuario
   * @param referrer - Identificador del referrer
   * @returns Datos completos del referido
   */
  static async getReferralStats(referrer: string): Promise<ReferralData> {
    try {
      // Obtener eventos del referrer
      const events = await this.getReferralEvents(referrer);

      // Calcular estadísticas
      const totalCommissions = events.reduce((sum, e) => sum + e.commission, 0);
      const referralCount = events.length;
      const tier = await this.getReferrerTier(referrer);

      // Generar link actualizado
      const referralLink = this.generateLink(referrer, tier);

      return {
        referrer,
        totalCommissions,
        referralCount,
        referralLink,
        tier,
        email: await this.getReferrerEmail(referrer)
      };

    } catch (error: any) {
      console.error('Error getting referral stats:', error);
      throw new Error(`Failed to get referral stats: ${error?.message || 'Unknown error'}`);
    }
  }

  /**
   * Obtiene nota detallada sobre la comisión
   * @param amount - Monto base
   * @param tier - Nivel del referrer
   * @returns Nota formateada con detalles de comisión
   */
  static getReferralNote(amount: number, tier: ReferralTier = 'bronze'): string {
    const rate = TIER_CONFIG[tier].rate;
    const commission = amount * rate;
    const bonus = ((rate - 0.5) * 100).toFixed(1);

    const benefits = TIER_CONFIG[tier].benefits.join(', ');

    return `
      💰 Commission Calculation:
      • Base amount: ${amount.toLocaleString()} BTC
      • Tier: ${tier.toUpperCase()} (${rate * 100}% rate)
      • Bonus: ${bonus}% above base
      • Commission: ${commission.toLocaleString()} BTC
      • Benefits: ${benefits}
      
      Status: Pending settlement (50% of revenue contribution)
    `.trim().replace(/\s+/g, ' ');
  }

  /**
   * Verifica la validez de un link de referido
   * @param ref - Identificador del referrer
   * @param timestamp - Timestamp del link
   * @param signature - Firma de verificación
   * @returns true si el link es válido
   */
  static verifyReferralLink(ref: string, timestamp: string, signature: string): boolean {
    try {
      // Verificar que el timestamp no sea muy antiguo (7 días)
      const ts = parseInt(timestamp);
      const now = Date.now();
      const maxAge = 7 * 24 * 60 * 60 * 1000; // 7 días

      if (now - ts > maxAge) {
        console.warn('Referral link expired');
        return false;
      }

      // Recalcular firma
      const expectedSig = this.generateSignature(ref, ts);

      // Comparación segura de firmas
      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expectedSig)
      );

    } catch (error) {
      console.error('Error verifying referral link:', error);
      return false;
    }
  }

  // ==========================================================================
  // MÉTODOS PRIVADOS
  // ==========================================================================

  /**
   * Genera una firma para validar links de referido
   */
  private static generateSignature(referrer: string, timestamp: number): string {
    const secret = process.env.REFERRAL_SECRET || 'default-secret-change-in-production';
    const data = `${referrer}:${timestamp}`;
    return crypto
      .createHmac('sha256', secret)
      .update(data)
      .digest('hex')
      .substring(0, 8); // Primeros 8 caracteres para URLs cortas
  }

  /**
   * Obtiene el nivel de un referrer basado en su rendimiento
   */
  private static async getReferrerTier(referrer: string): Promise<ReferralTier> {
    try {
      // Intentar obtener de KV primero
      const stored = await kv.get<{ tier: ReferralTier }>(
        `${this.KV_PREFIX}${referrer}:tier`
      );

      if (stored) {
        return stored.tier;
      }

      // Calcular nivel basado en estadísticas
      const events = await this.getReferralEvents(referrer);
      const totalVolume = events.reduce((sum, e) => sum + e.amount, 0);
      const referralCount = events.length;

      // Determinar nivel según thresholds
      if (referralCount >= TIER_CONFIG.platinum.minReferrals &&
        totalVolume >= TIER_CONFIG.platinum.minVolume) {
        return 'platinum';
      }
      if (referralCount >= TIER_CONFIG.gold.minReferrals &&
        totalVolume >= TIER_CONFIG.gold.minVolume) {
        return 'gold';
      }
      if (referralCount >= TIER_CONFIG.silver.minReferrals &&
        totalVolume >= TIER_CONFIG.silver.minVolume) {
        return 'silver';
      }

      return 'bronze';

    } catch (error: any) {
      console.error('Error getting referrer tier:', error);
      return 'bronze'; // Default a bronze en caso de error
    }
  }

  /**
   * Guarda un evento de referido en KV
   */
  private static async saveReferralEvent(event: ReferralEvent): Promise<void> {
    try {
      // Guardar por ID
      await kv.set(
        `${this.EVENT_PREFIX}${event.id}`,
        event,
        { ex: 60 * 60 * 24 * 365 } // 1 año
      );

      // Guardar en lista del referrer
      await kv.lpush(
        `${this.KV_PREFIX}${event.referrer}:events`,
        event.id
      );

    } catch (error: any) {
      console.error('Error saving referral event:', error);
      throw error;
    }
  }

  /**
   * Obtiene todos los eventos de un referrer
   */
  private static async getReferralEvents(referrer: string): Promise<ReferralEvent[]> {
    try {
      // Obtener IDs de eventos
      const eventIds = await kv.lrange(
        `${this.KV_PREFIX}${referrer}:events`,
        0,
        -1
      ) as string[];

      if (!eventIds.length) {
        return [];
      }

      // Obtener eventos completos
      const events = await Promise.all(
        eventIds.map(id => kv.get<ReferralEvent>(`${this.EVENT_PREFIX}${id}`))
      );

      return (events.filter(Boolean) as ReferralEvent[]).sort((a, b) =>
        new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
      );

    } catch (error: any) {
      console.error('Error getting referral events:', error);
      return [];
    }
  }

  /**
   * Obtiene email del referrer (mock - en producción vendría de Aureo)
   */
  private static async getReferrerEmail(referrer: string): Promise<string | undefined> {
    // Mock - En producción, esto vendría de la API de Aureo
    return `${referrer}@example.com`;
  }

  /**
   * Notifica a Aureo sobre un nuevo referido via webhook
   */
  private static async notifyAureo(event: ReferralEvent): Promise<void> {
    const webhookUrl = process.env.AUREO_WEBHOOK_URL;
    const apiKey = process.env.AUREO_API_KEY;

    if (!webhookUrl || !apiKey) {
      console.warn('Aureo webhook not configured, skipping notification');
      return;
    }

    try {
      const response = await fetch(webhookUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          'X-Signature': this.generateWebhookSignature(event)
        },
        body: JSON.stringify({
          event: 'referral.created',
          data: {
            id: event.id,
            referrer: event.referrer,
            referredUser: event.referredUser,
            amount: event.amount,
            commission: event.commission,
            timestamp: event.timestamp.toISOString(),
            tier: await this.getReferrerTier(event.referrer)
          }
        })
      });

      if (!response.ok) {
        throw new Error(`Aureo webhook failed: ${response.statusText}`);
      }

      const result = await response.json() as AureoApiResponse;
      console.log('Aureo notification sent:', result);

    } catch (error: any) {
      console.error('Error notifying Aureo:', error);
      // No lanzamos error para no interrumpir el flujo principal
    }
  }

  /**
   * Genera firma para webhook de Aureo
   */
  private static generateWebhookSignature(event: ReferralEvent): string {
    const secret = process.env.AUREO_WEBHOOK_SECRET || 'default-secret';
    const payload = `${event.id}:${event.referrer}:${event.amount}`;

    return crypto
      .createHmac('sha256', secret)
      .update(payload)
      .digest('hex');
  }
}

// ============================================================================
// EXPORTACIONES ADICIONALES
// ============================================================================



/**
 * Configuración de niveles exportada para uso en otros módulos
 */
export const REFERRAL_TIERS = TIER_CONFIG;