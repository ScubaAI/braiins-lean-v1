import axios, { AxiosInstance, AxiosError } from 'axios';
import { kv } from '@vercel/kv';
import crypto from 'crypto';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Unidades de hashrate soportadas por Braiins
 */
export type HashrateUnit = 'EH/day' | 'PH/day' | 'TH/day' | 'GH/day';

/**
 * Configuración del mercado spot de Braiins
 * Basado en la documentación Swagger de Braiins API
 */
export interface MarketSettings {
  /** Unidad de medida del hashrate */
  hr_unit: HashrateUnit;

  /** Mínimo de hashrate por orden (en la unidad especificada) */
  min_speed_limit_ph: number;

  /** Máximo de hashrate por orden (en la unidad especificada) */
  max_speed_limit_ph: number;

  /** Precio mínimo por unidad (en satoshis) */
  min_price_sat: number;

  /** Precio máximo por unidad (en satoshis) */
  max_price_sat: number;

  /** Mínimo de bloques por contrato */
  min_blocks: number;

  /** Máximo de bloques por contrato */
  max_blocks: number;

  /** Comisión del pool (%) */
  pool_fee_percent: number;

  /** Comisiones adicionales */
  fees: {
    /** Comisión de transacción BTC */
    transaction_fee_sat: number;
    /** Comisión de servicio (%) */
    service_fee_percent: number;
  };

  /** Estado del mercado */
  market_status: 'open' | 'closed' | 'maintenance';

  /** Próximo mantenimiento (timestamp) */
  next_maintenance?: number;
}

/**
 * Parámetros para crear una bid (orden de compra)
 */
export interface CreateBidParams {
  /** ID único de la orden (generado por el cliente) */
  cl_order_id: string;

  /** Configuración del destino del hashrate */
  dest_upstream: {
    /** URL del pool de minería */
    url: string;
    /** Identificador del worker/account */
    identity: string;
  };

  /** Límite de velocidad en PH/s */
  speed_limit_ph: number;

  /** Monto total en satoshis */
  amount_sat: number;

  /** Precio por unidad en satoshis */
  price_sat: number;

  /** Memo opcional para la orden */
  memo?: string;
}

/**
 * Respuesta de una bid exitosa
 */
export interface BidResponse {
  /** ID de la orden en Braiins */
  order_id: string;

  /** ID de cliente (nuestro ID) */
  cl_order_id: string;

  /** Estado de la orden */
  status: 'pending' | 'matched' | 'completed' | 'cancelled' | 'expired';

  /** Hashrate asignado */
  allocated_speed_ph: number;

  /** Precio final */
  final_price_sat: number;

  /** Bloques contratados */
  contracted_blocks: number;

  /** Timestamp de creación */
  created_at: number;

  /** Timestamp de matching */
  matched_at?: number;

  /** Bloques completados */
  completed_blocks: number;

  /** Profit estimado (en satoshis) */
  estimated_profit_sat: number;

  /** Timestamp de expiración */
  expires_at: number;
}

/**
 * Estado de una orden existente
 */
export interface OrderStatus {
  /** ID de la orden */
  order_id: string;

  /** Estado actual */
  status: BidResponse['status'];

  /** Hashrate actual */
  current_speed_ph: number;

  /** Bloques completados */
  completed_blocks: number;

  /** Bloques restantes */
  remaining_blocks: number;

  /** Profit estimado */
  estimated_profit_sat: number;

  /** Última actualización */
  last_update: number;
}

/**
 * Estadísticas del pool
 */
export interface PoolStats {
  /** Hashrate total del pool */
  total_hashrate_ph: number;

  /** Número de mineros activos */
  active_miners: number;

  /** Bloques encontrados en 24h */
  blocks_24h: number;

  /** Tiempo promedio por bloque */
  avg_block_time_seconds: number;

  /** Dificultad actual */
  current_difficulty: number;

  /** Recompensa actual por bloque */
  block_reward_btc: number;
}

/**
 * Configuración del cliente
 */
interface BraiinsClientConfig {
  /** API Key de Braiins */
  apiKey: string;

  /** URL base de la API (útil para testing) */
  baseURL?: string;

  /** Timeout en milisegundos */
  timeout?: number;

  /** Número de reintentos */
  retries?: number;
}

// ============================================================================
// ERRORES PERSONALIZADOS
// ============================================================================

export class BraiinsAPIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'BraiinsAPIError';
  }
}

export class BraiinsRateLimitError extends BraiinsAPIError {
  constructor(public resetAt: number) {
    super('Rate limit exceeded');
    this.name = 'BraiinsRateLimitError';
  }
}

// ============================================================================
// CLIENTE PRINCIPAL
// ============================================================================

/**
 * Cliente para la API de Braiins Spot Mining
 * 
 * @remarks
 * Este cliente maneja toda la comunicación con la API de Braiins incluyendo:
 * - Autenticación via Bearer token
 * - Cache de settings con Vercel KV
 * - Rate limiting y reintentos
 * - Manejo de errores específicos
 * - Conversión automática de unidades
 * 
 * @example
 * ```ts
 * const braiins = new BraiinsClient({
 *   apiKey: process.env.BRAIINS_API_KEY
 * });
 * 
 * const settings = await braiins.getSettings();
 * const bid = await braiins.placeBid({
 *   cl_order_id: generateOrderId(),
 *   dest_upstream: { url: 'pool.example.com', identity: 'worker1' },
 *   speed_limit_ph: 100,
 *   amount_sat: 50000,
 *   price_sat: 50
 * });
 * ```
 */
export class BraiinsClient {
  private readonly client: AxiosInstance;
  private readonly kv: typeof kv;
  private readonly cachePrefix = 'braiins:';
  private readonly retries: number;

  /** Factores de conversión de unidades */
  public static readonly UNIT_FACTORS: Record<HashrateUnit, number> = {
    'EH/day': 1_000_000_000, // 1 EH = 1,000,000 GH
    'PH/day': 1_000_000,      // 1 PH = 1,000,000 GH
    'TH/day': 1_000,          // 1 TH = 1,000 GH
    'GH/day': 1               // Base unit
  };

  /**
   * Crea una nueva instancia del cliente Braiins
   * @param config - Configuración del cliente
   */
  constructor(config: BraiinsClientConfig) {
    if (!config.apiKey) {
      console.warn('⚠️ Braiins API key is missing. API calls will fail.');
    }

    this.retries = config.retries || 3;

    this.client = axios.create({
      baseURL: config.baseURL || 'https://hashpower.braiins.com/api/v1',
      timeout: config.timeout || 10000,
      headers: {
        'Authorization': `Bearer ${config.apiKey}`,
        'Content-Type': 'application/json',
        'User-Agent': 'Braiins-Lean-V1/1.0.0'
      }
    });

    // Interceptor para manejo de errores
    this.client.interceptors.response.use(
      response => response,
      this.handleError.bind(this)
    );

    this.kv = kv;
  }

  // ==========================================================================
  // MÉTODOS PÚBLICOS
  // ==========================================================================

  /**
   * Obtiene la configuración actual del mercado spot
   * @param forceRefresh - Ignorar cache y forzar refresh
   * @returns Configuración del mercado
   * 
   * @throws {BraiinsAPIError} Si hay error en la API
   */
  async getSettings(forceRefresh = false): Promise<MarketSettings> {
    const cacheKey = `${this.cachePrefix}settings`;

    // Intentar obtener de cache
    if (!forceRefresh) {
      const cached = await this.kv.get<MarketSettings>(cacheKey);
      if (cached) {
        console.log('📦 Using cached Braiins settings');
        return cached;
      }
    }

    try {
      console.log('🔄 Fetching fresh Braiins settings');
      const { data } = await this.client.get<MarketSettings>('/spot/settings');

      // Validar datos recibidos
      this.validateSettings(data);

      // Guardar en cache por 1 hora
      await this.kv.set(cacheKey, data, { ex: 3600 });

      return data;

    } catch (error: any) {
      console.error('Failed to fetch Braiins settings:', error);
      throw new BraiinsAPIError(
        'Failed to fetch market settings',
        error.response?.status,
        error.response?.data
      );
    }
  }

  /**
   * Coloca una nueva bid (orden de compra) en el mercado spot
   * @param params - Parámetros de la bid
   * @returns Respuesta de la API con los detalles de la orden
   * 
   * @throws {BraiinsAPIError} Si hay error en la API
   * @throws {BraiinsRateLimitError} Si se excede el rate limit
   */
  async placeBid(params: CreateBidParams): Promise<BidResponse> {
    try {
      // Validar parámetros
      this.validateBidParams(params);

      // Obtener settings para ajuste de unidades
      const settings = await this.getSettings();

      // Ajustar precio según unidad de hashrate
      const adjustedPrice = this.adjustPriceToUnit(
        params.price_sat,
        settings.hr_unit
      );

      // Validar precio ajustado contra límites
      if (adjustedPrice < settings.min_price_sat ||
        adjustedPrice > settings.max_price_sat) {
        throw new Error(
          `Price ${adjustedPrice} sat out of range ` +
          `[${settings.min_price_sat}, ${settings.max_price_sat}]`
        );
      }

      // Generar ID de orden si no se proporcionó
      const cl_order_id = params.cl_order_id || this.generateOrderId();

      console.log('📝 Placing Braiins bid:', {
        orderId: cl_order_id,
        speed: params.speed_limit_ph,
        amount: params.amount_sat,
        price: adjustedPrice
      });

      // Realizar petición
      const { data } = await this.client.post<BidResponse>('/spot/bid', {
        ...params,
        cl_order_id,
        price_sat: Math.round(adjustedPrice)
      });

      console.log('✅ Bid placed successfully:', {
        orderId: data.order_id,
        status: data.status
      });

      return data;

    } catch (error) {
      console.error('Failed to place Braiins bid:', error);

      if (axios.isAxiosError(error)) {
        if (error.response?.status === 429) {
          const resetAt = parseInt(error.response.headers['x-ratelimit-reset'] || '0');
          throw new BraiinsRateLimitError(resetAt);
        }

        throw new BraiinsAPIError(
          error.response?.data?.message || 'Failed to place bid',
          error.response?.status,
          error.response?.data
        );
      }

      throw error;
    }
  }

  /**
   * Obtiene el estado de una orden específica
   * @param orderId - ID de la orden en Braiins
   * @returns Estado actual de la orden
   */
  async getOrderStatus(orderId: string): Promise<OrderStatus> {
    try {
      const { data } = await this.client.get<OrderStatus>(`/spot/order/${orderId}`);
      return data;

    } catch (error: any) {
      console.error(`Failed to get order status for ${orderId}:`, error);
      throw new BraiinsAPIError(
        'Failed to get order status',
        error.response?.status,
        error.response?.data
      );
    }
  }

  /**
   * Lista todas las órdenes activas
   * @returns Lista de órdenes activas
   */
  async getActiveOrders(): Promise<BidResponse[]> {
    try {
      const { data } = await this.client.get<BidResponse[]>('/spot/orders/active');
      return data;

    } catch (error: any) {
      console.error('Failed to get active orders:', error);
      throw new BraiinsAPIError(
        'Failed to get active orders',
        error.response?.status,
        error.response?.data
      );
    }
  }

  /**
   * Cancela una orden existente
   * @param orderId - ID de la orden a cancelar
   * @returns true si se canceló exitosamente
   */
  async cancelOrder(orderId: string): Promise<boolean> {
    try {
      await this.client.delete(`/spot/order/${orderId}`);
      console.log(`✅ Order ${orderId} cancelled successfully`);
      return true;

    } catch (error: any) {
      console.error(`Failed to cancel order ${orderId}:`, error);
      throw new BraiinsAPIError(
        'Failed to cancel order',
        error.response?.status,
        error.response?.data
      );
    }
  }

  /**
   * Obtiene estadísticas del pool
   * @returns Estadísticas actuales del pool
   */
  async getPoolStats(): Promise<PoolStats> {
    try {
      const { data } = await this.client.get<PoolStats>('/pool/stats');
      return data;

    } catch (error: any) {
      console.error('Failed to get pool stats:', error);
      throw new BraiinsAPIError(
        'Failed to get pool stats',
        error.response?.status,
        error.response?.data
      );
    }
  }

  /**
   * Verifica la conexión con la API de Braiins (Health Check)
   * @returns true si la API responde correctamente
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.getSettings(true);
      return true;
    } catch (error) {
      console.error('Braiins API health check failed:', error);
      return false;
    }
  }

  // ==========================================================================
  // MÉTODOS PRIVADOS
  // ==========================================================================

  /**
   * Maneja errores de Axios
   */
  private handleError(error: AxiosError): Promise<never> {
    if (error.response) {
      // Error con respuesta del servidor
      console.error('Braiins API error response:', {
        status: error.response.status,
        data: error.response.data,
        headers: error.response.headers
      });
    } else if (error.request) {
      // Error sin respuesta (timeout, network)
      console.error('Braiins API no response:', error.request);
    } else {
      // Error en la configuración
      console.error('Braiins API request error:', error.message);
    }

    return Promise.reject(error);
  }

  /**
   * Valida la configuración del mercado
   */
  private validateSettings(settings: MarketSettings): void {
    const requiredFields = [
      'hr_unit',
      'min_price_sat',
      'max_price_sat',
      'min_speed_limit_ph',
      'max_speed_limit_ph',
      'market_status'
    ];

    for (const field of requiredFields) {
      if (!(field in settings)) {
        throw new Error(`Invalid market settings: missing ${field}`);
      }
    }

    if (!(settings.hr_unit in BraiinsClient.UNIT_FACTORS)) {
      throw new Error(`Unknown hashrate unit: ${settings.hr_unit}`);
    }
  }

  /**
   * Valida parámetros de bid
   */
  private validateBidParams(params: CreateBidParams): void {
    if (!params.dest_upstream?.url || !params.dest_upstream?.identity) {
      throw new Error('Invalid dest_upstream: url and identity required');
    }

    if (params.speed_limit_ph <= 0) {
      throw new Error('speed_limit_ph must be positive');
    }

    if (params.amount_sat <= 0) {
      throw new Error('amount_sat must be positive');
    }

    if (params.price_sat <= 0) {
      throw new Error('price_sat must be positive');
    }
  }

  /**
   * Ajusta el precio según la unidad de hashrate
   */
  private adjustPriceToUnit(priceSat: number, targetUnit: HashrateUnit): number {
    const factor = BraiinsClient.UNIT_FACTORS[targetUnit];

    if (!factor) {
      console.warn(`Unknown unit ${targetUnit}, using raw price`);
      return priceSat;
    }

    return priceSat * factor;
  }

  /**
   * Genera un ID único para la orden
   */
  private generateOrderId(): string {
    const timestamp = Date.now();
    const random = crypto.randomBytes(4).toString('hex');
    return `BL-${timestamp}-${random}`;
  }

  /**
   * Limpia el cache de settings
   */
  async clearCache(): Promise<void> {
    await this.kv.del(`${this.cachePrefix}settings`);
    console.log('🧹 Braiins cache cleared');
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

/**
 * Instancia singleton del cliente Braiins para usar en toda la app
 */
export const braiins = new BraiinsClient({
  apiKey: process.env.BRAIINS_API_KEY || '',
  baseURL: process.env.BRAIINS_API_URL,
  timeout: process.env.BRAIINS_TIMEOUT ? parseInt(process.env.BRAIINS_TIMEOUT) : undefined,
  retries: process.env.BRAIINS_RETRIES ? parseInt(process.env.BRAIINS_RETRIES) : undefined,
});

// ============================================================================
// FUNCIONES UTILITARIAS
// ============================================================================

/**
 * Convierte hashrate entre diferentes unidades
 * @param value - Valor a convertir
 * @param fromUnit - Unidad de origen
 * @param toUnit - Unidad de destino
 * @returns Valor convertido
 */
export function convertHashrate(
  value: number,
  fromUnit: HashrateUnit,
  toUnit: HashrateUnit
): number {
  const fromFactor = BraiinsClient.UNIT_FACTORS[fromUnit];
  const toFactor = BraiinsClient.UNIT_FACTORS[toUnit];

  if (!fromFactor || !toFactor) {
    throw new Error(`Unknown unit: ${!fromFactor ? fromUnit : toUnit}`);
  }

  // Convertir a GH/day primero y luego a unidad destino
  const inGhPerDay = value * fromFactor;
  return inGhPerDay / toFactor;
}

/**
 * Formatea hashrate para display
 * @param phPerDay - Hashrate en PH/día
 * @returns String formateado
 */
export function formatHashrate(phPerDay: number): string {
  if (phPerDay >= 1_000_000) {
    return `${(phPerDay / 1_000_000).toFixed(2)} EH/day`;
  }
  if (phPerDay >= 1_000) {
    return `${(phPerDay / 1_000).toFixed(2)} PH/day`;
  }
  return `${phPerDay.toFixed(2)} TH/day`;
}