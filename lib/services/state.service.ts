import { kv } from '@vercel/kv';
import crypto from 'crypto';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Estados posibles para una bid (orden)
 */
export type BidStatus =
  | 'pending'      // En espera de ser matcheada
  | 'active'       // Activa y minando
  | 'completed'    // Completada exitosamente
  | 'cancelled'    // Cancelada por el usuario
  | 'expired'      // Expirada sin matchear
  | 'failed';      // Falló durante la ejecución

/**
 * Interfaz completa de una bid (orden)
 */
export interface Bid {
  /** ID único de la orden */
  id: string;

  /** ID en Braiins (si fue enviada) */
  braiinsOrderId?: string;

  /** Monto en SAT/Th */
  amount: number;

  /** Precio en SAT */
  price: number;

  /** Prioridad de la orden */
  priority: 'High' | 'Standard' | 'Low';

  /** Estado actual */
  status: BidStatus;

  /** Hashrate asignado (TH/s) */
  hashrate?: number;

  /** Bloques contratados */
  blocks?: number;

  /** Bloques completados */
  completedBlocks?: number;

  /** Profit generado hasta ahora (BTC) */
  profitGenerated?: number;

  /** Timestamp de creación */
  createdAt: string;

  /** Timestamp de última actualización */
  updatedAt: string;

  /** Timestamp de matching (cuando se activa) */
  matchedAt?: string;

  /** Timestamp de finalización */
  completedAt?: string;

  /** Metadatos adicionales */
  metadata?: Record<string, any>;

  /** Factura de BTCPay asociada */
  invoiceId?: string;
}

/**
 * Estadísticas del sistema
 */
export interface SystemStats {
  /** Total de órdenes procesadas */
  totalOrders: number;

  /** Tasa de éxito (%) */
  successRate: number;

  /** Tiempo promedio de matching (segundos) */
  avgMatchingTime: number;

  /** Profit promedio por orden */
  avgProfitPerOrder: number;

  /** Últimas 24h */
  last24h: {
    orders: number;
    profit: number;
    hashrate: number;
  };
}

/**
 * Estado principal del sistema
 */
export interface SystemState {
  /** Exposición activa total en BTC */
  exposure: number;

  /** Mapa de bids activas (id -> Bid) */
  activeBids: Record<string, Bid>;

  /** Profit total acumulado */
  totalProfit: number;

  /** Profit del período actual */
  currentPeriodProfit: number;

  /** Hashrate total activo (TH/s) */
  totalHashrate: number;

  /** Estadísticas del sistema */
  stats: SystemStats;

  /** Configuración actual */
  config: {
    minBidAmount: number;
    maxBidAmount: number;
    autoReinvest: boolean;
    riskLevel: 'low' | 'medium' | 'high';
  };

  /** Historial de eventos */
  eventLog: SystemEvent[];

  /** Último asentamiento procesado */
  lastSettlement?: any;

  /** Último bid automático colocado */
  lastAutoBid?: string;

  /** Última actualización */
  lastUpdate: string;

  /** Versión del estado */
  version: number;
}

/**
 * Evento del sistema para auditoría
 */
export interface SystemEvent {
  /** ID único del evento */
  id: string;

  /** Tipo de evento */
  type: 'bid_created' | 'bid_matched' | 'bid_completed' | 'bid_cancelled' |
  'profit_recorded' | 'config_updated' | 'system_start' | 'system_error';

  /** Datos del evento */
  data: Record<string, any>;

  /** Timestamp */
  timestamp: string;

  /** Nivel de severidad */
  severity: 'info' | 'warning' | 'error';
}

/**
 * Snapshot del estado para backup/restore
 */
export interface StateSnapshot {
  id: string;
  state: SystemState;
  createdAt: string;
  comment?: string;
}

// ============================================================================
// ERRORES PERSONALIZADOS
// ============================================================================

export class StateError extends Error {
  constructor(message: string, public operation: string) {
    super(message);
    this.name = 'StateError';
  }
}

export class StateConflictError extends StateError {
  constructor(message: string) {
    super(message, 'conflict');
    this.name = 'StateConflictError';
  }
}

// ============================================================================
// SERVICIO DE ESTADO
// ============================================================================

/**
 * Servicio de gestión de estado del sistema
 * 
 * @remarks
 * Este servicio maneja toda la persistencia de datos usando Vercel KV:
 * - Estado actual del sistema
 * - Bids activas e históricas
 * - Eventos de auditoría
 * - Snapshots para backup
 * 
 * @example
 * ```ts
 * const state = await StateService.getState();
 * console.log(`Current exposure: ${state.exposure} BTC`);
 * 
 * await StateService.updateState({
 *   exposure: 2.5,
 *   totalProfit: 0.15
 * });
 * ```
 */
export class StateService {
  private static readonly STATE_KEY = 'braiins:system:state';
  private static readonly BIDS_KEY = 'braiins:bids:';
  private static readonly EVENTS_KEY = 'braiins:events:';
  private static readonly SNAPSHOTS_KEY = 'braiins:snapshots';
  private static readonly CURRENT_VERSION = 1;

  private static instance: StateService;
  private stateCache: SystemState | null = null;
  private cacheTimeout: number = 5000; // 5 segundos
  private lastCacheTime: number = 0;

  private constructor() { }

  /**
   * Obtiene la instancia singleton del servicio
   */
  public static getInstance(): StateService {
    if (!StateService.instance) {
      StateService.instance = new StateService();
    }
    return StateService.instance;
  }

  // ==========================================================================
  // MÉTODOS PRIVADOS
  // ==========================================================================

  /**
   * Genera un ID único
   */
  private generateId(prefix: string = ''): string {
    const timestamp = Date.now();
    const random = crypto.randomBytes(4).toString('hex');
    return prefix ? `${prefix}_${timestamp}_${random}` : `${timestamp}_${random}`;
  }

  /**
   * Valida que el estado sea consistente
   */
  private validateState(state: SystemState): void {
    // Verificar que exposure coincida con activeBids
    const calculatedExposure = Object.values(state.activeBids)
      .filter(bid => bid.status === 'active')
      .reduce((sum, bid) => sum + (bid.profitGenerated || 0), 0);

    if (Math.abs(state.exposure - calculatedExposure) > 0.0001) {
      console.warn('⚠️ State inconsistency detected:', {
        reported: state.exposure,
        calculated: calculatedExposure
      });
    }
  }

  /**
   * Obtiene el estado base por defecto
   */
  private getDefaultState(): SystemState {
    return {
      exposure: 0,
      activeBids: {},
      totalProfit: 0,
      currentPeriodProfit: 0,
      totalHashrate: 0,
      stats: {
        totalOrders: 0,
        successRate: 100,
        avgMatchingTime: 0,
        avgProfitPerOrder: 0,
        last24h: {
          orders: 0,
          profit: 0,
          hashrate: 0
        }
      },
      config: {
        minBidAmount: 0.01,
        maxBidAmount: 10,
        autoReinvest: false,
        riskLevel: 'medium'
      },
      eventLog: [],
      lastUpdate: new Date().toISOString(),
      version: StateService.CURRENT_VERSION
    };
  }

  /**
   * Registra un evento en el log
   */
  public async logEvent(
    type: SystemEvent['type'],
    data: Record<string, any>,
    severity: SystemEvent['severity'] = 'info'
  ): Promise<void> {
    const event: SystemEvent = {
      id: this.generateId('evt'),
      type,
      data,
      timestamp: new Date().toISOString(),
      severity
    };

    // Guardar evento en KV (últimos 1000 eventos)
    const eventsKey = `${StateService.EVENTS_KEY}recent`;
    await kv.lpush(eventsKey, event);
    await kv.ltrim(eventsKey, 0, 999);

    // Actualizar estado en memoria
    const state = await this.getState();
    state.eventLog = [event, ...state.eventLog.slice(0, 49)]; // Mantener últimos 50 en memoria
    await this.setState(state, false); // No logear para evitar recursión
  }

  // ==========================================================================
  // MÉTODOS PÚBLICOS
  // ==========================================================================

  /**
   * Obtiene el estado actual del sistema
   * @param forceRefresh - Ignorar cache y forzar lectura de KV
   * @returns Estado del sistema
   */
  async getState(forceRefresh: boolean = false): Promise<SystemState> {
    try {
      // Usar cache si es válido
      const now = Date.now();
      if (!forceRefresh &&
        this.stateCache &&
        now - this.lastCacheTime < this.cacheTimeout) {
        return this.stateCache;
      }

      // Leer de KV
      const state = await kv.get<SystemState>(StateService.STATE_KEY);

      if (!state) {
        // Crear estado inicial
        const defaultState = this.getDefaultState();
        await this.setState(defaultState, false);

        await this.logEvent('system_start', {
          message: 'System initialized with default state'
        }, 'info');

        this.stateCache = defaultState;
        this.lastCacheTime = now;
        return defaultState;
      }

      // Validar versión
      if (state.version !== StateService.CURRENT_VERSION) {
        console.log(`⚠️ State version mismatch: ${state.version} -> ${StateService.CURRENT_VERSION}`);
        // Aquí se podría implementar migración
      }

      // Validar consistencia
      this.validateState(state);

      this.stateCache = state;
      this.lastCacheTime = now;
      return state;

    } catch (error: any) {
      console.error('❌ Failed to get state:', error);
      throw new StateError(`Failed to get state: ${error.message}`, 'get');
    }
  }

  /**
   * Actualiza el estado del sistema
   * @param updates - Actualizaciones parciales
   * @param logUpdate - Si debe logear la actualización
   * @returns Estado actualizado
   */
  async updateState(
    updates: Partial<SystemState>,
    logUpdate: boolean = true
  ): Promise<SystemState> {
    try {
      const current = await this.getState(true); // Forzar refresh para evitar conflictos

      // Aplicar actualizaciones
      const next: SystemState = {
        ...current,
        ...updates,
        lastUpdate: new Date().toISOString()
      };

      // Si se actualizaron activeBids, recalcular exposición
      if (updates.activeBids) {
        next.exposure = Object.values(next.activeBids)
          .filter(bid => bid.status === 'active')
          .reduce((sum, bid) => sum + (bid.profitGenerated || 0), 0);

        next.totalHashrate = Object.values(next.activeBids)
          .filter(bid => bid.status === 'active')
          .reduce((sum, bid) => sum + (bid.hashrate || 0), 0);
      }

      // Validar estado antes de guardar
      this.validateState(next);

      // Guardar en KV
      await kv.set(StateService.STATE_KEY, next);

      // Actualizar cache
      this.stateCache = next;
      this.lastCacheTime = Date.now();

      // Logear actualización si se solicita
      if (logUpdate) {
        await this.logEvent('config_updated', {
          updates: Object.keys(updates)
        }, 'info');
      }

      return next;

    } catch (error: any) {
      console.error('❌ Failed to update state:', error);
      throw new StateError(`Failed to update state: ${error.message}`, 'update');
    }
  }

  /**
   * Alias para updateState (compatibilidad con código existente)
   */
  async setState(updates: Partial<SystemState>, logUpdate: boolean = true): Promise<SystemState> {
    return this.updateState(updates, logUpdate);
  }

  // ==========================================================================
  // MÉTODOS DE BIDS
  // ==========================================================================

  /**
   * Añade una nueva bid al estado
   * @param bid - Bid a añadir
   * @returns Bid creada con ID
   */
  async addBid(bid: Omit<Bid, 'id' | 'createdAt' | 'updatedAt' | 'status'>): Promise<Bid> {
    const newBid: Bid = {
      ...bid,
      id: this.generateId('bid'),
      status: 'pending',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const state = await this.getState();

    await this.updateState({
      activeBids: {
        ...state.activeBids,
        [newBid.id]: newBid
      }
    });

    await this.logEvent('bid_created', {
      bidId: newBid.id,
      amount: newBid.amount,
      priority: newBid.priority
    }, 'info');

    return newBid;
  }

  /**
   * Actualiza una bid existente
   * @param bidId - ID de la bid
   * @param updates - Actualizaciones
   * @returns Bid actualizada
   */
  async updateBid(bidId: string, updates: Partial<Bid>): Promise<Bid> {
    const state = await this.getState();

    if (!state.activeBids[bidId]) {
      throw new StateError(`Bid ${bidId} not found`, 'update_bid');
    }

    const updatedBid: Bid = {
      ...state.activeBids[bidId],
      ...updates,
      updatedAt: new Date().toISOString()
    };

    await this.updateState({
      activeBids: {
        ...state.activeBids,
        [bidId]: updatedBid
      }
    });

    // Log si cambió el estado
    if (updates.status && updates.status !== state.activeBids[bidId].status) {
      await this.logEvent(`bid_${updates.status}` as any, {
        bidId,
        previousStatus: state.activeBids[bidId].status,
        newStatus: updates.status
      }, updates.status === 'failed' ? 'error' : 'info');
    }

    return updatedBid;
  }

  /**
   * Obtiene una bid por ID
   * @param bidId - ID de la bid
   * @returns Bid o undefined si no existe
   */
  async getBid(bidId: string): Promise<Bid | undefined> {
    const state = await this.getState();
    return state.activeBids[bidId];
  }

  /**
   * Obtiene todas las bids activas
   * @returns Lista de bids activas
   */
  async getActiveBids(): Promise<Bid[]> {
    const state = await this.getState();
    return Object.values(state.activeBids).filter(
      bid => bid.status === 'active' || bid.status === 'pending'
    );
  }

  /**
   * Obtiene bids por estado
   * @param status - Estado a filtrar
   * @returns Lista de bids
   */
  async getBidsByStatus(status: BidStatus): Promise<Bid[]> {
    const state = await this.getState();
    return Object.values(state.activeBids).filter(bid => bid.status === status);
  }

  /**
   * Elimina bids completadas antiguas
   * @param olderThan - Fecha límite
   * @returns Número de bids archivadas
   */
  async archiveOldBids(olderThan: Date): Promise<number> {
    const state = await this.getState();
    const toArchive: string[] = [];

    const updatedBids = { ...state.activeBids };

    for (const [id, bid] of Object.entries(updatedBids)) {
      if (bid.status === 'completed' || bid.status === 'failed') {
        const completedAt = new Date(bid.completedAt || bid.updatedAt);
        if (completedAt < olderThan) {
          delete updatedBids[id];
          toArchive.push(id);
        }
      }
    }

    if (toArchive.length > 0) {
      await this.updateState({ activeBids: updatedBids });

      await this.logEvent('system_start', {
        message: `Archived ${toArchive.length} old bids`,
        bids: toArchive
      }, 'info');
    }

    return toArchive.length;
  }

  // ==========================================================================
  // MÉTODOS DE PROFIT
  // ==========================================================================

  /**
   * Registra profit de una bid
   * @param bidId - ID de la bid
   * @param profit - Profit generado
   */
  async recordProfit(bidId: string, profit: number): Promise<void> {
    const state = await this.getState();
    const bid = state.activeBids[bidId];

    if (!bid) {
      throw new StateError(`Bid ${bidId} not found`, 'record_profit');
    }

    const updatedBid = {
      ...bid,
      profitGenerated: (bid.profitGenerated || 0) + profit
    };

    await this.updateState({
      activeBids: {
        ...state.activeBids,
        [bidId]: updatedBid
      },
      totalProfit: state.totalProfit + profit,
      currentPeriodProfit: state.currentPeriodProfit + profit
    });

    await this.logEvent('profit_recorded', {
      bidId,
      profit,
      totalProfit: state.totalProfit + profit
    }, 'info');
  }

  // ==========================================================================
  // MÉTODOS DE SNAPSHOTS
  // ==========================================================================

  /**
   * Crea un snapshot del estado actual
   * @param comment - Comentario opcional
   * @returns Snapshot creado
   */
  async createSnapshot(comment?: string): Promise<StateSnapshot> {
    const state = await this.getState();

    const snapshot: StateSnapshot = {
      id: this.generateId('snap'),
      state: JSON.parse(JSON.stringify(state)), // Deep clone
      createdAt: new Date().toISOString(),
      comment
    };

    await kv.lpush(StateService.SNAPSHOTS_KEY, snapshot);
    await kv.ltrim(StateService.SNAPSHOTS_KEY, 0, 49); // Mantener últimos 50 snapshots

    await this.logEvent('system_start', {
      message: 'State snapshot created',
      snapshotId: snapshot.id
    }, 'info');

    return snapshot;
  }

  /**
   * Restaura un snapshot
   * @param snapshotId - ID del snapshot
   */
  async restoreSnapshot(snapshotId: string): Promise<void> {
    const snapshots = await kv.lrange<StateSnapshot>(StateService.SNAPSHOTS_KEY, 0, -1);
    const snapshot = snapshots.find(s => s.id === snapshotId);

    if (!snapshot) {
      throw new StateError(`Snapshot ${snapshotId} not found`, 'restore');
    }

    await this.setState(snapshot.state);

    await this.logEvent('system_start', {
      message: 'State restored from snapshot',
      snapshotId
    }, 'warning');
  }

  /**
   * Lista snapshots disponibles
   * @returns Lista de snapshots
   */
  async listSnapshots(): Promise<StateSnapshot[]> {
    return kv.lrange<StateSnapshot>(StateService.SNAPSHOTS_KEY, 0, -1);
  }

  // ==========================================================================
  // MÉTODOS DE CONFIGURACIÓN
  // ==========================================================================

  /**
   * Actualiza la configuración del sistema
   * @param config - Nueva configuración
   */
  async updateConfig(config: Partial<SystemState['config']>): Promise<void> {
    const state = await this.getState();

    await this.updateState({
      config: {
        ...state.config,
        ...config
      }
    });
  }

  /**
   * Resetea el estado a valores iniciales
   */
  async resetState(): Promise<void> {
    await this.createSnapshot('Auto-backup before reset');

    const defaultState = this.getDefaultState();
    await this.setState(defaultState);

    await this.logEvent('system_start', {
      message: 'System state reset to defaults'
    }, 'warning');
  }

  // ==========================================================================
  // MÉTODOS DE MANTENIMIENTO
  // ==========================================================================

  /**
   * Limpia el cache
   */
  clearCache(): void {
    this.stateCache = null;
    this.lastCacheTime = 0;
  }

  /**
   * Obtiene estadísticas de rendimiento del estado
   */
  async getStateStats(): Promise<Record<string, any>> {
    const state = await this.getState();

    return {
      activeBidsCount: Object.keys(state.activeBids).length,
      totalProfit: state.totalProfit,
      exposure: state.exposure,
      totalHashrate: state.totalHashrate,
      eventLogSize: state.eventLog.length,
      lastUpdate: state.lastUpdate,
      version: state.version
    };
  }
}

// ============================================================================
// SINGLETON EXPORT
// ============================================================================

/**
 * Instancia singleton del servicio de estado
 */
export const stateService = StateService.getInstance();

// ============================================================================
// FUNCIONES DE COMPATIBILIDAD (para código existente)
// ============================================================================

/**
 * @deprecated Usar stateService.getState() en su lugar
 */
export async function getState(): Promise<SystemState> {
  return stateService.getState();
}

/**
 * @deprecated Usar stateService.updateState() en su lugar
 */
export async function updateState(updates: Partial<SystemState>): Promise<SystemState> {
  return stateService.updateState(updates);
}
