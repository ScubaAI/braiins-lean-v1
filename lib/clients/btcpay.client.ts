import crypto from 'crypto';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Estados posibles de una factura en BTCPay
 */
export type InvoiceStatus =
  | 'New'
  | 'Processing'
  | 'Expired'
  | 'Invalid'
  | 'Settled'
  | 'Paid'
  | 'Confirmed'
  | 'Completed'
  | 'Failed';

/**
 * Tipos de moneda soportados
 */
export type Currency = 'BTC' | 'SAT' | 'USD' | 'EUR';

/**
 * Interfaz principal de una factura BTCPay
 */
export interface BTCPayInvoice {
  /** ID único de la factura */
  id: string;

  /** Estado actual */
  status: InvoiceStatus;

  /** Monto de la factura */
  amount: number;

  /** Moneda */
  currency: Currency;

  /** Precio en BTC (si la moneda no es BTC) */
  btcPrice?: string;

  /** Link de pago para el checkout */
  checkoutLink: string;

  /** Dirección de pago on-chain */
  address?: string;

  /** Lightning invoice (si aplica) */
  lightningInvoice?: string;

  /** Tiempo de expiración */
  expirationTime: number;

  /** Tiempo de creación */
  createdTime: number;

  /** Metadatos adicionales */
  metadata?: Record<string, any>;

  /** Monto pagado */
  paidAmount?: number;

  /** Confirmaciones requeridas */
  requiredConfirmations?: number;

  /** Confirmaciones actuales */
  currentConfirmations?: number;
}

/**
 * Parámetros para crear una factura
 */
export interface CreateInvoiceParams {
  /** Monto */
  amount: number;

  /** Moneda (default: BTC) */
  currency?: Currency;

  /** ID de orden interno (para tracking) */
  orderId?: string;

  /** Metadatos adicionales */
  metadata?: Record<string, any>;

  /** Descripción de la factura */
  description?: string;

  /** URL de retorno después del pago */
  redirectURL?: string;

  /** URL de notificación (webhook) */
  notificationURL?: string;

  /** Tiempo de expiración en minutos */
  expirationMinutes?: number;

  /** Métodos de pago permitidos */
  paymentMethods?: ('BTC-OnChain' | 'BTC-LightningNetwork')[];
}

/**
 * Webhook de BTCPay (cuando una factura se actualiza)
 */
export interface BTCPayWebhookPayload {
  /** ID del evento */
  deliveryId: string;

  /** ID del webhook */
  webhookId: string;

  /** Tipo de evento */
  type: 'InvoiceCreated' | 'InvoiceReceivedPayment' | 'InvoicePaymentSettled' | 'InvoiceProcessing' | 'InvoiceExpired' | 'InvoiceSettled' | 'InvoiceInvalid';

  /** Timestamp */
  timestamp: number;

  /** Datos de la factura */
  invoiceId: string;

  /** Estado de la factura */
  status: InvoiceStatus;

  /** Datos adicionales específicos del evento */
  data?: any;
}

/**
 * Estadísticas de liquidaciones
 */
export interface SettlementStats {
  /** Total liquidado en BTC */
  totalSettledBTC: number;

  /** Número de facturas liquidadas */
  totalInvoices: number;

  /** Facturas del período actual */
  currentPeriodInvoices: number;

  /** Monto del período actual */
  currentPeriodAmount: number;

  /** Última liquidación */
  lastSettlement?: {
    invoiceId: string;
    amount: number;
    timestamp: number;
  };

  /** Promedio por factura */
  averageAmount: number;
}

/**
 * Configuración del cliente
 */
interface BTCPayClientConfig {
  /** API Key de BTCPay */
  apiKey: string;

  /** ID de la tienda */
  storeId: string;

  /** URL base de la API (opcional) */
  baseURL?: string;

  /** Secreto del webhook para validación */
  webhookSecret?: string;

  /** Tiempo de expiración default en minutos */
  defaultExpirationMinutes?: number;
}

// ============================================================================
// ERRORES PERSONALIZADOS
// ============================================================================

export class BTCPayAPIError extends Error {
  constructor(
    message: string,
    public statusCode?: number,
    public response?: any
  ) {
    super(message);
    this.name = 'BTCPayAPIError';
  }
}

export class BTCPayWebhookError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BTCPayWebhookError';
  }
}

// ============================================================================
// CLIENTE PRINCIPAL
// ============================================================================

/**
 * Cliente para la API de BTCPay Server (Greenfield API)
 * 
 * @remarks
 * Este cliente maneja la integración con BTCPay Server para:
 * - Creación de facturas de pago
 * - Seguimiento de liquidaciones
 * - Webhooks para actualizaciones en tiempo real
 * - Conciliación automática con órdenes de mining
 * 
 * @example
 * ```ts
 * const btcpay = new BTCPayClient({
 *   apiKey: process.env.BTCPAY_API_KEY,
 *   storeId: process.env.BTCPAY_STORE_ID,
 *   webhookSecret: process.env.BTCPAY_WEBHOOK_SECRET
 * });
 * 
 * const invoice = await btcpay.createInvoice({
 *   amount: 0.001,
 *   currency: 'BTC',
 *   orderId: 'B-9201'
 * });
 * ```
 */
export class BTCPayClient {
  private readonly baseURL: string;
  private readonly apiKey: string;
  private readonly storeId: string;
  private readonly webhookSecret?: string;
  private readonly defaultExpirationMinutes: number;

  constructor(config: BTCPayClientConfig) {
    if (!config.apiKey) {
      console.warn('⚠️ BTCPay API key is missing. API calls will fail.');
    }
    if (!config.storeId) {
      console.warn('⚠️ BTCPay store ID is missing. API calls will fail.');
    }

    this.apiKey = config.apiKey;
    this.storeId = config.storeId;
    this.baseURL = config.baseURL || 'https://mainnet.demo.btcpayserver.org/api/v1';
    this.webhookSecret = config.webhookSecret;
    this.defaultExpirationMinutes = config.defaultExpirationMinutes || 30;
  }

  // ==========================================================================
  // MÉTODOS PRIVADOS
  // ==========================================================================

  /**
   * Realiza una petición a la API de BTCPay
   */
  private async request<T>(
    path: string,
    options: RequestInit = {}
  ): Promise<T> {
    const url = `${this.baseURL}${path}`;

    const headers = {
      'Authorization': `token ${this.apiKey}`,
      'Content-Type': 'application/json',
      'Accept': 'application/json',
      'User-Agent': 'Braiins-Lean-V1/1.0.0',
      ...options.headers
    };

    console.log(`📡 BTCPay Request: ${options.method || 'GET'} ${path}`);

    try {
      const response = await fetch(url, {
        ...options,
        headers,
        // Timeout de 10 segundos
        signal: AbortSignal.timeout(10000)
      });

      const responseData = await response.text();

      if (!response.ok) {
        console.error('❌ BTCPay API error:', {
          status: response.status,
          statusText: response.statusText,
          data: responseData
        });

        throw new BTCPayAPIError(
          `BTCPay API error: ${response.status} ${response.statusText}`,
          response.status,
          responseData
        );
      }

      // Parsear JSON si hay contenido
      const data = responseData ? JSON.parse(responseData) : null;

      console.log(`✅ BTCPay Response: ${response.status}`);
      return data as T;

    } catch (error: any) {
      if (error instanceof BTCPayAPIError) {
        throw error;
      }

      console.error('❌ BTCPay request failed:', error);
      throw new BTCPayAPIError(
        `Request failed: ${error.message}`,
        500,
        error
      );
    }
  }

  // ==========================================================================
  // MÉTODOS DE FACTURAS
  // ==========================================================================

  /**
   * Crea una nueva factura de pago
   * @param params - Parámetros de la factura
   * @returns Factura creada
   * 
   * @example
   * ```ts
   * const invoice = await btcpay.createInvoice({
   *   amount: 0.05,
   *   currency: 'BTC',
   *   orderId: '#B-9201',
   *   metadata: { bidId: 'B-9201', customer: 'miner123' }
   * });
   * ```
   */
  async createInvoice(params: CreateInvoiceParams): Promise<BTCPayInvoice> {
    try {
      // Validar parámetros
      if (params.amount <= 0) {
        throw new Error('Amount must be positive');
      }

      const body: any = {
        amount: params.amount.toString(),
        currency: params.currency || 'BTC',
        metadata: {
          ...params.metadata,
          orderId: params.orderId,
          description: params.description
        },
        checkout: {
          speedPolicy: 'HighSpeed',
          paymentMethods: params.paymentMethods || ['BTC-OnChain', 'BTC-LightningNetwork'],
          expirationMinutes: params.expirationMinutes || this.defaultExpirationMinutes,
          ...(params.redirectURL && { redirectURL: params.redirectURL }),
          ...(params.notificationURL && { notificationURL: params.notificationURL })
        }
      };

      // Crear factura
      const invoice = await this.request<BTCPayInvoice>(
        `/stores/${this.storeId}/invoices`,
        {
          method: 'POST',
          body: JSON.stringify(body)
        }
      );

      console.log(`💰 Invoice created: ${invoice.id} for ${params.amount} ${params.currency}`);

      return invoice;

    } catch (error: any) {
      console.error('Failed to create BTCPay invoice:', error);
      throw error;
    }
  }

  /**
   * Obtiene una factura por su ID
   * @param invoiceId - ID de la factura
   * @returns Factura
   */
  async getInvoice(invoiceId: string): Promise<BTCPayInvoice> {
    try {
      const invoice = await this.request<BTCPayInvoice>(
        `/stores/${this.storeId}/invoices/${invoiceId}`
      );

      return invoice;

    } catch (error: any) {
      console.error(`Failed to get invoice ${invoiceId}:`, error);
      throw error;
    }
  }

  /**
   * Actualiza una factura existente
   * @param invoiceId - ID de la factura
   * @param metadata - Nuevos metadatos
   * @returns Factura actualizada
   */
  async updateInvoice(
    invoiceId: string,
    metadata: Record<string, any>
  ): Promise<BTCPayInvoice> {
    try {
      const invoice = await this.request<BTCPayInvoice>(
        `/stores/${this.storeId}/invoices/${invoiceId}`,
        {
          method: 'PUT',
          body: JSON.stringify({ metadata })
        }
      );

      return invoice;

    } catch (error) {
      console.error(`Failed to update invoice ${invoiceId}:`, error);
      throw error;
    }
  }

  /**
   * Obtiene facturas filtradas por estado
   * @param status - Estado de las facturas
   * @param skip - Número de registros a saltar
   * @param take - Número de registros a tomar
   * @returns Lista de facturas
   */
  async getInvoicesByStatus(
    status: InvoiceStatus,
    skip = 0,
    take = 50
  ): Promise<BTCPayInvoice[]> {
    try {
      const queryParams = new URLSearchParams({
        status,
        skip: skip.toString(),
        take: take.toString()
      });

      const invoices = await this.request<BTCPayInvoice[]>(
        `/stores/${this.storeId}/invoices?${queryParams}`
      );

      return invoices;

    } catch (error: any) {
      console.error(`Failed to get invoices with status ${status}:`, error);
      throw error;
    }
  }

  /**
   * Obtiene todas las facturas liquidadas (Settled)
   * @param fromDate - Desde fecha (opcional)
   * @returns Facturas liquidadas
   */
  async getSettledInvoices(fromDate?: Date): Promise<BTCPayInvoice[]> {
    try {
      let invoices = await this.getInvoicesByStatus('Settled', 0, 100);

      if (fromDate) {
        const fromTimestamp = fromDate.getTime();
        invoices = invoices.filter(
          inv => inv.createdTime >= fromTimestamp
        );
      }

      return invoices;

    } catch (error) {
      console.error('Failed to get settled invoices:', error);
      throw error;
    }
  }

  /**
   * Obtiene estadísticas de liquidaciones
   * @returns Estadísticas de liquidaciones
   */
  async getSettlementStats(): Promise<SettlementStats> {
    try {
      const settledInvoices = await this.getSettledInvoices();

      // Últimas 24h
      const oneDayAgo = new Date();
      oneDayAgo.setDate(oneDayAgo.getDate() - 1);

      const currentPeriodInvoices = settledInvoices.filter(
        inv => inv.createdTime >= oneDayAgo.getTime()
      );

      const totalSettledBTC = settledInvoices.reduce(
        (sum, inv) => sum + (inv.currency === 'BTC' ? inv.amount : 0),
        0
      );

      const currentPeriodAmount = currentPeriodInvoices.reduce(
        (sum, inv) => sum + (inv.currency === 'BTC' ? inv.amount : 0),
        0
      );

      const lastSettlement = settledInvoices.length > 0
        ? settledInvoices.sort((a, b) => b.createdTime - a.createdTime)[0]
        : undefined;

      return {
        totalSettledBTC,
        totalInvoices: settledInvoices.length,
        currentPeriodInvoices: currentPeriodInvoices.length,
        currentPeriodAmount,
        lastSettlement: lastSettlement ? {
          invoiceId: lastSettlement.id,
          amount: lastSettlement.amount,
          timestamp: lastSettlement.createdTime
        } : undefined,
        averageAmount: settledInvoices.length > 0
          ? totalSettledBTC / settledInvoices.length
          : 0
      };

    } catch (error: any) {
      console.error('Failed to get settlement stats:', error);
      throw error;
    }
  }

  // ==========================================================================
  // MÉTODOS DE WEBHOOK
  // ==========================================================================

  /**
   * Verifica la firma de un webhook entrante
   * @param payload - Cuerpo del webhook
   * @param signature - Firma del header 'BTCPay-Sig'
   * @returns true si la firma es válida
   */
  verifyWebhookSignature(payload: string, signature: string): boolean {
    if (!this.webhookSecret) {
      console.warn('Webhook secret not configured, skipping signature verification');
      return true;
    }

    try {
      const expectedSignature = crypto
        .createHmac('sha256', this.webhookSecret)
        .update(payload)
        .digest('hex');

      // Comparación segura para evitar timing attacks
      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expectedSignature)
      );

    } catch (error: any) {
      console.error('Webhook signature verification failed:', error);
      return false;
    }
  }

  /**
   * Procesa un webhook entrante
   * @param payload - Cuerpo del webhook
   * @param signature - Firma del header
   * @returns Datos procesados del webhook
   * 
   * @throws {BTCPayWebhookError} Si la firma es inválida
   */
  processWebhook(payload: string, signature: string): BTCPayWebhookPayload {
    // Verificar firma
    if (!this.verifyWebhookSignature(payload, signature)) {
      throw new BTCPayWebhookError('Invalid webhook signature');
    }

    try {
      const data = JSON.parse(payload) as BTCPayWebhookPayload;

      console.log(`🔔 Webhook received: ${data.type} for invoice ${data.invoiceId}`);

      return data;

    } catch (error: any) {
      console.error('Failed to parse webhook payload:', error);
      throw new BTCPayWebhookError('Invalid webhook payload');
    }
  }

  // ==========================================================================
  // MÉTODOS DE PAGOS Y LIQUIDACIONES
  // ==========================================================================

  /**
   * Marca una factura como pagada manualmente (para testing/overrides)
   * @param invoiceId - ID de la factura
   * @param transactionId - ID de la transacción
   * @returns Factura actualizada
   */
  async markInvoiceAsPaid(
    invoiceId: string,
    transactionId?: string
  ): Promise<BTCPayInvoice> {
    try {
      const invoice = await this.request<BTCPayInvoice>(
        `/stores/${this.storeId}/invoices/${invoiceId}/payment`,
        {
          method: 'POST',
          body: JSON.stringify({
            transactionId,
            status: 'Settled'
          })
        }
      );

      console.log(`💰 Invoice ${invoiceId} marked as paid`);

      return invoice;

    } catch (error: any) {
      console.error(`Failed to mark invoice ${invoiceId} as paid:`, error);
      throw error;
    }
  }

  /**
   * Arquea facturas antiguas
   * @param olderThan - Facturas más antiguas que esta fecha
   * @returns Número de facturas arquivadas
   */
  async archiveInvoices(olderThan: Date): Promise<number> {
    try {
      const invoices = await this.getInvoicesByStatus('Settled', 0, 1000);

      const toArchive = invoices.filter(
        inv => inv.createdTime < olderThan.getTime()
      );

      for (const invoice of toArchive) {
        await this.request(
          `/stores/${this.storeId}/invoices/${invoice.id}/archive`,
          { method: 'POST' }
        );
      }

      console.log(`📦 Archived ${toArchive.length} invoices`);

      return toArchive.length;

    } catch (error: any) {
      console.error('Failed to archive invoices:', error);
      throw error;
    }
  }

  // ==========================================================================
  // MÉTODOS DE SALUD Y MONITOREO
  // ==========================================================================

  /**
   * Verifica la salud de la conexión con BTCPay
   * @returns true si la conexión es exitosa
   */
  async healthCheck(): Promise<boolean> {
    try {
      await this.request(`/stores/${this.storeId}/invoices?skip=0&take=1`);
      return true;

    } catch (error: any) {
      console.error('BTCPay health check failed:', error);
      return false;
    }
  }

  /**
   * Obtiene el balance de la tienda
   * @returns Balance en BTC
   */
  async getStoreBalance(): Promise<number> {
    try {
      const data = await this.request<{ balance: string }>(
        `/stores/${this.storeId}/payment-methods/onchain/BTC/balance`
      );

      return parseFloat(data.balance);

    } catch (error: any) {
      console.error('Failed to get store balance:', error);
      throw error;
    }
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

/**
 * Instancia singleton del cliente BTCPay para usar en toda la app
 */
export const btcpay = new BTCPayClient({
  apiKey: process.env.BTCPAY_API_KEY || '',
  storeId: process.env.BTCPAY_STORE_ID || '',
  baseURL: process.env.BTCPAY_API_URL,
  webhookSecret: process.env.BTCPAY_WEBHOOK_SECRET
});

// ============================================================================
// FUNCIONES UTILITARIAS
// ============================================================================

/**
 * Formatea una factura para mostrar en el dashboard
 */
export function formatInvoiceForDisplay(invoice: BTCPayInvoice): string {
  const date = new Date(invoice.createdTime).toLocaleString();
  return `💰 Invoice ${invoice.id}
  Amount: ${invoice.amount} ${invoice.currency}
  Status: ${invoice.status}
  Created: ${date}
  Link: ${invoice.checkoutLink}`;
}

/**
 * Agrupa facturas por estado
 */
export function groupInvoicesByStatus(invoices: BTCPayInvoice[]): Record<InvoiceStatus, number> {
  return invoices.reduce((acc, inv) => {
    acc[inv.status] = (acc[inv.status] || 0) + 1;
    return acc;
  }, {} as Record<InvoiceStatus, number>);
}

// ============================================================================
// EJEMPLO DE USO CON WEBHOOK
// ============================================================================

/**
 * Ejemplo de handler para webhook en Next.js API route
 * 
 * @example
 * ```ts
 * // app/api/webhooks/btcpay/route.ts
 * import { btcpay } from '@/lib/clients/btcpay.client';
 * import { NextRequest } from 'next/server';
 * 
 * export async function POST(req: NextRequest) {
 *   const payload = await req.text();
 *   const signature = req.headers.get('btcpay-sig');
 *   
 *   try {
 *     const webhook = btcpay.processWebhook(payload, signature);
 *     
 *     if (webhook.type === 'InvoiceSettled') {
 *       // Actualizar orden de mining
 *       await updateMiningOrder(webhook.invoiceId);
 *     }
 *     
 *     return NextResponse.json({ received: true });
 *   } catch (error) {
 *     return NextResponse.json(
 *       { error: error.message },
 *       { status: 401 }
 *     );
 *   }
 * }
 * ```
 */