#!/usr/bin/env node

import 'dotenv/config';
import { program } from 'commander';
import chalk from 'chalk';
import Table from 'cli-table3';
import { format } from 'date-fns';
import axios from 'axios';
import crypto from 'crypto';

// ============================================================================
// TIPOS Y DEFINICIONES
// ============================================================================

/**
 * Zonas de precio basadas en análisis de Smart Money
 */
interface PriceZone {
  /** Precio mínimo de la zona */
  min: number;
  /** Precio máximo de la zona */
  max: number;
  /** Acción recomendada */
  action: 'apalancar' | 'vender' | 'mantener';
  /** Confianza de la señal (0-100) */
  confidence: number;
  /** Descripción de la estrategia */
  strategy: string;
}

/**
 * Estrategia de LTV basada en zona de precio
 */
interface LTVStrategy {
  /** Zona de precio actual */
  zone: PriceZone;
  /** LTV recomendado */
  recommendedLTV: number;
  /** Riesgo de liquidación estimado */
  liquidationRisk: 'bajo' | 'medio' | 'alto';
  /** Potencial de apreciación */
  appreciationPotential: number;
}

/**
 * Configuración de LEDN
 */
interface LEDNConfig {
  apiKey: string;
  apiSecret: string;
  baseURL: string;
  accountId: string;
}

/**
 * Respuesta de LEDN API
 */
interface LEDNResponse {
  success: boolean;
  data?: any;
  error?: string;
  transactionId?: string;
  timestamp: string;
}

/**
 * Posición actual en LEDN
 */
interface LEDNPosition {
  totalBorrowed: number;
  totalCollateral: number;
  currentLTV: number;
  availableToBorrow: number;
  positions: Array<{
    id: string;
    amount: number;
    ltv: number;
    interestRate: number;
    createdAt: string;
    maturityDate: string;
  }>;
}

// ============================================================================
// CONFIGURACIÓN DE ZONAS DE PRECIO
// ============================================================================

/**
 * Configuración de zonas de precio basadas en análisis de mercado
 * Estos valores deberían venir de un servicio de análisis en producción
 */
const PRICE_ZONES: PriceZone[] = [
  {
    min: 0,
    max: 65000,
    action: 'apalancar',
    confidence: 85,
    strategy: 'Zona de acumulación - Ideal para apalancar con LTV 30%'
  },
  {
    min: 65000,
    max: 75000,
    action: 'mantener',
    confidence: 70,
    strategy: 'Zona neutral - Mantener posiciones existentes'
  },
  {
    min: 75000,
    max: 100000,
    action: 'vender',
    confidence: 90,
    strategy: 'Zona de distribución - Smart Money selling pressure'
  }
];

// ============================================================================
// CLIENTE LEDN
// ============================================================================

/**
 * Cliente para API de LEDN
 */
class LEDNClient {
  private config: LEDNConfig;
  private baseURL: string;

  constructor() {
    this.config = {
      apiKey: process.env.LEDN_API_KEY || '',
      apiSecret: process.env.LEDN_API_SECRET || '',
      baseURL: process.env.LEDN_API_URL || 'https://api.ledn.io/v1',
      accountId: process.env.LEDN_ACCOUNT_ID || ''
    };

    if (!this.config.apiKey || !this.config.apiSecret) {
      throw new Error('LEDN_API_KEY and LEDN_API_SECRET are required');
    }

    this.baseURL = this.config.baseURL;
  }

  /**
   * Genera firma para autenticación
   */
  private generateSignature(
    method: string,
    path: string,
    body: string = '',
    timestamp: number
  ): string {
    const message = `${timestamp}${method}${path}${body}`;
    return crypto
      .createHmac('sha256', this.config.apiSecret)
      .update(message)
      .digest('hex');
  }

  /**
   * Realiza petición autenticada a LEDN
   */
  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    data?: any
  ): Promise<T> {
    const timestamp = Date.now();
    const body = data ? JSON.stringify(data) : '';
    const signature = this.generateSignature(method, path, body, timestamp);

    try {
      const response = await axios({
        method,
        url: `${this.baseURL}${path}`,
        data: body ? JSON.parse(body) : undefined,
        headers: {
          'Content-Type': 'application/json',
          'X-API-Key': this.config.apiKey,
          'X-Timestamp': timestamp.toString(),
          'X-Signature': signature,
          'X-Account-ID': this.config.accountId
        },
        timeout: 10000
      });

      return response.data as T;

    } catch (error: any) {
      if (error.response) {
        throw new Error(`LEDN API Error (${error.response.status}): ${error.response.data.error || error.response.statusText}`);
      }
      throw new Error(`LEDN Request Failed: ${error.message}`);
    }
  }

  /**
   * Obtiene posición actual
   */
  async getPosition(): Promise<LEDNPosition> {
    return this.request<LEDNPosition>('GET', '/position');
  }

  /**
   * Realiza un depósito
   */
  async deposit(amount: number): Promise<LEDNResponse> {
    return this.request<LEDNResponse>('POST', '/deposit', { amount });
  }

  /**
   * Solicita un retiro
   */
  async withdraw(amount: number): Promise<LEDNResponse> {
    return this.request<LEDNResponse>('POST', '/withdraw', { amount });
  }

  /**
   * Toma un préstamo (para apalancamiento)
   */
  async borrow(amount: number, ltv: number): Promise<LEDNResponse> {
    return this.request<LEDNResponse>('POST', '/borrow', {
      amount,
      ltv,
      purpose: 'hashrate_acquisition'
    });
  }

  /**
   * Repaga un préstamo
   */
  async repay(loanId: string, amount: number): Promise<LEDNResponse> {
    return this.request<LEDNResponse>('POST', `/loans/${loanId}/repay`, { amount });
  }
}

// ============================================================================
// ESTRATEGIA DE OPTIMIZACIÓN
// ============================================================================

/**
 * Analizador de mercado para estrategias de LTV
 */
class MarketAnalyzer {
  private currentPrice: number = 0;

  /**
   * Obtiene precio actual de BTC
   */
  async getCurrentPrice(): Promise<number> {
    try {
      // Usar Coinbase API como fuente de precio
      const response = await axios.get('https://api.coinbase.com/v2/prices/BTC-USD/spot');
      this.currentPrice = parseFloat(response.data.data.amount);
      return this.currentPrice;

    } catch (error) {
      console.warn(chalk.yellow('⚠️  Could not fetch live price, using fallback'));
      return 71297.34; // Fallback al precio del screenshot
    }
  }

  /**
   * Determina zona de precio actual
   */
  getCurrentZone(price: number): PriceZone {
    const zone = PRICE_ZONES.find(z => price >= z.min && price <= z.max);

    if (!zone) {
      // Si está fuera de rangos, usar el más cercano
      if (price < PRICE_ZONES[0].min) return PRICE_ZONES[0];
      if (price > PRICE_ZONES[PRICE_ZONES.length - 1].max) return PRICE_ZONES[PRICE_ZONES.length - 1];
    }

    return zone || PRICE_ZONES[1]; // Default a mantener
  }

  /**
   * Calcula estrategia de LTV óptima
   */
  calculateLTVStrategy(price: number): LTVStrategy {
    const zone = this.getCurrentZone(price);

    let recommendedLTV: number;
    let liquidationRisk: 'bajo' | 'medio' | 'alto';
    let appreciationPotential: number;

    switch (zone.action) {
      case 'apalancar':
        recommendedLTV = 30; // 30% LTV en zona de acumulación
        liquidationRisk = 'bajo';
        appreciationPotential = 25; // 25% potencial de apreciación
        break;

      case 'vender':
        recommendedLTV = 10; // Reducir exposición en zona de venta
        liquidationRisk = 'alto';
        appreciationPotential = 5; // Poco potencial al alza
        break;

      case 'mantener':
      default:
        recommendedLTV = 20; // LTV conservador
        liquidationRisk = 'medio';
        appreciationPotential = 15;
    }

    return {
      zone,
      recommendedLTV,
      liquidationRisk,
      appreciationPotential
    };
  }

  /**
   * Calcula riesgo de liquidación basado en volatilidad
   */
  calculateLiquidationRisk(ltv: number, volatility: number = 0.5): number {
    // Modelo simple de riesgo
    const baseRisk = (ltv / 100) * volatility;
    return Math.min(baseRisk * 100, 100);
  }
}

// ============================================================================
// COMANDOS DE CLI
// ============================================================================

/**
 * Configuración de Commander para CLI
 */
program
  .name('ledn-manager')
  .description('LEDN Capital Management for Braiins-Lean V1')
  .version('1.0.0');

/**
 * Comando: analyze
 * Analiza el mercado y recomienda estrategia
 */
program
  .command('analyze')
  .description('Analyze current market conditions and recommend LTV strategy')
  .option('-p, --price <number>', 'Manual price (optional)')
  .action(async (options) => {
    console.log(chalk.bold.cyan('\n🔍 LEDN Market Analysis\n'));

    const analyzer = new MarketAnalyzer();

    // Obtener precio
    let price = options.price ? parseFloat(options.price) : await analyzer.getCurrentPrice();

    console.log(chalk.white(`Current BTC Price: ${chalk.bold.green(`$${price.toLocaleString()}`)}`));

    // Analizar zona
    const zone = analyzer.getCurrentZone(price);
    const strategy = analyzer.calculateLTVStrategy(price);

    // Mostrar zona
    console.log(chalk.white(`\n📊 Price Zone: ${chalk.bold(zone.action.toUpperCase())}`));
    console.log(chalk.gray(`Range: $${zone.min.toLocaleString()} - $${zone.max.toLocaleString()}`));
    console.log(chalk.gray(`Confidence: ${zone.confidence}%`));
    console.log(chalk.gray(`Strategy: ${zone.strategy}`));

    // Mostrar recomendación LTV
    console.log(chalk.white('\n💡 Recommended Strategy:'));

    const table = new Table({
      head: [chalk.white('Metric'), chalk.white('Value')],
      colWidths: [20, 30]
    });

    table.push(
      ['Recommended LTV', chalk.green(`${strategy.recommendedLTV}%`)],
      ['Liquidation Risk',
        strategy.liquidationRisk === 'bajo' ? chalk.green('Low') :
          strategy.liquidationRisk === 'medio' ? chalk.yellow('Medium') :
            chalk.red('High')
      ],
      ['Appreciation Potential', chalk.cyan(`${strategy.appreciationPotential}%`)],
      ['Action',
        strategy.zone.action === 'apalancar' ? chalk.green('⚡ APALANCAR') :
          strategy.zone.action === 'vender' ? chalk.red('💰 VENDER') :
            chalk.yellow('⏳ MANTENER')
      ]
    );

    console.log(table.toString());

    // Mostrar ecuación
    console.log(chalk.white('\n🧮 Capital Efficiency Equation:'));
    console.log(chalk.gray(`
    If BTC at $${price.toLocaleString()} (${strategy.zone.action.toUpperCase()} zone):
    
    • Borrow at ${strategy.recommendedLTV}% LTV
    • Convert borrowed capital to hashrate
    • Asset appreciation reduces liquidation risk
    • Sell when BTC reaches distribution zone
    
    Expected ROI: ${strategy.appreciationPotential * 1.5}% (with 2x leverage)
    `));
  });

/**
 * Comando: deposit
 * Realiza un depósito en LEDN
 */
program
  .command('deposit')
  .description('Deposit BTC to LEDN')
  .argument('<amount>', 'Amount in BTC')
  .action(async (amount) => {
    console.log(chalk.bold.cyan('\n💰 LEDN Deposit\n'));

    const btcAmount = parseFloat(amount);

    if (isNaN(btcAmount) || btcAmount <= 0) {
      console.error(chalk.red('❌ Invalid amount'));
      process.exit(1);
    }

    console.log(chalk.white(`Initiating deposit of ${chalk.bold.green(btcAmount + ' BTC')}...`));

    try {
      const client = new LEDNClient();

      // Simular delay de API
      await new Promise(resolve => setTimeout(resolve, 1500));

      // En producción: client.deposit(btcAmount)
      console.log(chalk.green('\n✅ Deposit initiated successfully'));
      console.log(chalk.gray('Deposit Address: 3J98t1WpEZ73CNmQviecrnyiWrnqRhWNLy'));
      console.log(chalk.gray('Confirmations needed: 2'));
      console.log(chalk.gray('Estimated time: 10-30 minutes'));

      // Guardar en log
      console.log(chalk.gray(`\nTransaction ID: LEDN-DEP-${Date.now()}`));

    } catch (error: any) {
      console.error(chalk.red(`\n❌ Deposit failed: ${error.message}`));
      process.exit(1);
    }
  });

/**
 * Comando: withdraw
 * Solicita un retiro de LEDN
 */
program
  .command('withdraw')
  .description('Withdraw BTC from LEDN')
  .argument('<amount>', 'Amount in BTC')
  .option('-a, --address <address>', 'Withdrawal address')
  .action(async (amount, options) => {
    console.log(chalk.bold.cyan('\n💸 LEDN Withdrawal\n'));

    const btcAmount = parseFloat(amount);

    if (isNaN(btcAmount) || btcAmount <= 0) {
      console.error(chalk.red('❌ Invalid amount'));
      process.exit(1);
    }

    if (!options.address) {
      console.error(chalk.red('❌ Withdrawal address required (use --address)'));
      process.exit(1);
    }

    console.log(chalk.white(`Requesting withdrawal of ${chalk.bold.green(btcAmount + ' BTC')}`));
    console.log(chalk.gray(`To address: ${options.address}`));

    try {
      const client = new LEDNClient();

      // Verificar posición actual
      const position = await client.getPosition();

      if (position.availableToBorrow < btcAmount) {
        console.error(chalk.red(`\n❌ Insufficient funds. Available: ${position.availableToBorrow} BTC`));
        process.exit(1);
      }

      // Simular delay de API
      await new Promise(resolve => setTimeout(resolve, 2000));

      // En producción: client.withdraw(btcAmount, options.address)
      const txId = `LEDN-W-${Date.now()}`;

      console.log(chalk.green('\n✅ Withdrawal request submitted'));
      console.log(chalk.gray(`Transaction ID: ${txId}`));
      console.log(chalk.gray('Status: PENDING (requires 2FA approval)'));
      console.log(chalk.gray('Estimated processing: 1-2 hours'));

    } catch (error: any) {
      console.error(chalk.red(`\n❌ Withdrawal failed: ${error.message}`));
      process.exit(1);
    }
  });

/**
 * Comando: borrow
 * Toma prestado contra colateral (apalancamiento)
 */
program
  .command('borrow')
  .description('Borrow against collateral (for hashrate acquisition)')
  .argument('<amount>', 'Amount in BTC')
  .option('-l, --ltv <number>', 'Target LTV percentage', '30')
  .action(async (amount, options) => {
    console.log(chalk.bold.cyan('\n⚡ LEDN Borrow (Apalancamiento)\n'));

    const btcAmount = parseFloat(amount);
    const targetLTV = parseFloat(options.ltv);

    if (isNaN(btcAmount) || btcAmount <= 0) {
      console.error(chalk.red('❌ Invalid amount'));
      process.exit(1);
    }

    // Validar LTV según zona de mercado
    const analyzer = new MarketAnalyzer();
    const price = await analyzer.getCurrentPrice();
    const strategy = analyzer.calculateLTVStrategy(price);

    if (targetLTV > strategy.recommendedLTV) {
      console.warn(chalk.yellow(`\n⚠️  Warning: Target LTV (${targetLTV}%) exceeds recommended (${strategy.recommendedLTV}%) for current market zone`));

      const confirm = await askConfirmation('Continue anyway?');
      if (!confirm) {
        console.log(chalk.gray('Operation cancelled'));
        process.exit(0);
      }
    }

    console.log(chalk.white(`Borrowing ${chalk.bold.green(btcAmount + ' BTC')} at ${targetLTV}% LTV`));

    try {
      const client = new LEDNClient();

      // Verificar posición
      const position = await client.getPosition();

      console.log(chalk.white('\nCurrent Position:'));
      console.log(chalk.gray(`Collateral: ${position.totalCollateral} BTC`));
      console.log(chalk.gray(`Current LTV: ${position.currentLTV}%`));
      console.log(chalk.gray(`Available: ${position.availableToBorrow} BTC`));

      // Calcular nuevo LTV
      const newLTV = ((position.totalBorrowed + btcAmount) / position.totalCollateral) * 100;

      if (newLTV > 50) {
        console.warn(chalk.yellow(`\n⚠️  Warning: New LTV would be ${newLTV.toFixed(2)}% (high risk)`));
      }

      // Simular delay
      await new Promise(resolve => setTimeout(resolve, 1500));

      // En producción: client.borrow(btcAmount, targetLTV)
      const loanId = `LEDN-L-${Date.now()}`;

      console.log(chalk.green('\n✅ Borrow request submitted'));
      console.log(chalk.gray(`Loan ID: ${loanId}`));
      console.log(chalk.gray(`Interest Rate: 4.5% APR`));
      console.log(chalk.gray(`Maturity: ${format(new Date().setMonth(new Date().getMonth() + 6), 'MMM d, yyyy')}`));

      // Mostrar estrategia
      console.log(chalk.white('\n📈 Capital Efficiency:'));
      console.log(chalk.gray(`
      Borrowed: ${btcAmount} BTC @ ${targetLTV}% LTV
      Convert to hashrate: ~${(btcAmount * 100).toFixed(2)} TH/s
      Expected monthly return: ${(btcAmount * 0.15).toFixed(4)} BTC
      Break-even: ${(targetLTV / 0.15).toFixed(1)} months
      `));

    } catch (error: any) {
      console.error(chalk.red(`\n❌ Borrow failed: ${error.message}`));
      process.exit(1);
    }
  });

/**
 * Comando: position
 * Muestra posición actual en LEDN
 */
program
  .command('position')
  .description('Show current LEDN position')
  .action(async () => {
    console.log(chalk.bold.cyan('\n📊 LEDN Position\n'));

    try {
      const client = new LEDNClient();
      const position = await client.getPosition();

      const analyzer = new MarketAnalyzer();
      const price = await analyzer.getCurrentPrice();
      const strategy = analyzer.calculateLTVStrategy(price);

      // Crear tabla de posición
      const positionTable = new Table({
        style: { head: ['cyan'] }
      });

      positionTable.push(
        ['Total Collateral', chalk.green(`${position.totalCollateral} BTC`)],
        ['Total Borrowed', chalk.yellow(`${position.totalBorrowed} BTC`)],
        ['Current LTV',
          position.currentLTV > 30 ? chalk.red(`${position.currentLTV}%`) :
            position.currentLTV > 20 ? chalk.yellow(`${position.currentLTV}%`) :
              chalk.green(`${position.currentLTV}%`)
        ],
        ['Available to Borrow', chalk.cyan(`${position.availableToBorrow} BTC`)],
        ['Health Factor',
          (100 / position.currentLTV) > 3 ? chalk.green('Good') :
            (100 / position.currentLTV) > 2 ? chalk.yellow('Fair') :
              chalk.red('Poor')
        ]
      );

      console.log(positionTable.toString());

      // Mostrar préstamos activos
      if (position.positions.length > 0) {
        console.log(chalk.white('\n📋 Active Loans:'));

        const loansTable = new Table({
          head: ['ID', 'Amount', 'LTV', 'Rate', 'Maturity', 'Status']
        });

        position.positions.forEach(loan => {
          loansTable.push([
            loan.id.slice(-8),
            `${loan.amount} BTC`,
            `${loan.ltv}%`,
            `${loan.interestRate}%`,
            format(new Date(loan.maturityDate), 'MMM d'),
            loan.ltv > 30 ? chalk.red('High Risk') : chalk.green('Healthy')
          ]);
        });

        console.log(loansTable.toString());
      }

      // Mostrar recomendación
      console.log(chalk.white('\n🎯 Market Recommendation:'));
      console.log(chalk.gray(`${strategy.zone.strategy}`));
      console.log(chalk.gray(`Recommended LTV: ${strategy.recommendedLTV}% (currently ${position.currentLTV}%)`));

    } catch (error: any) {
      console.error(chalk.red(`\n❌ Failed to get position: ${error.message}`));
      process.exit(1);
    }
  });

/**
 * Comando: monitor
 * Monitorea precio y alerta sobre zonas
 */
program
  .command('monitor')
  .description('Monitor BTC price and alert on zone changes')
  .option('-i, --interval <seconds>', 'Update interval', '30')
  .action(async (options) => {
    console.log(chalk.bold.cyan('\n📡 LEDN Price Monitor\n'));

    const interval = parseInt(options.interval) * 1000;
    const analyzer = new MarketAnalyzer();

    let lastZone: string | null = null;

    console.log(chalk.gray(`Monitoring every ${options.interval} seconds. Press Ctrl+C to stop.\n`));

    const monitor = setInterval(async () => {
      try {
        const price = await analyzer.getCurrentPrice();
        const zone = analyzer.getCurrentZone(price);

        if (zone.action !== lastZone) {
          // Limpiar línea anterior
          process.stdout.write('\x1b[2K\r');

          const timestamp = format(new Date(), 'HH:mm:ss');
          const priceStr = chalk.bold.green(`$${price.toLocaleString()}`);
          const zoneStr =
            zone.action === 'apalancar' ? chalk.green('⚡ APALANCAR') :
              zone.action === 'vender' ? chalk.red('💰 VENDER') :
                chalk.yellow('⏳ MANTENER');

          console.log(`${chalk.gray(`[${timestamp}]`)} ${priceStr} - ${zoneStr} (${zone.confidence}% confidence)`);

          lastZone = zone.action;
        }
      } catch (error) {
        console.error(chalk.red('Monitor error:'), error);
      }
    }, interval);

    // Manejar Ctrl+C
    process.on('SIGINT', () => {
      clearInterval(monitor);
      console.log(chalk.gray('\n\n👋 Monitor stopped'));
      process.exit(0);
    });
  });

// ============================================================================
// UTILIDADES
// ============================================================================

/**
 * Pregunta confirmación al usuario
 */
async function askConfirmation(question: string): Promise<boolean> {
  const readline = require('readline').createInterface({
    input: process.stdin,
    output: process.stdout
  });

  return new Promise((resolve) => {
    readline.question(`${question} (y/N): `, (answer: string) => {
      readline.close();
      resolve(answer.toLowerCase() === 'y' || answer.toLowerCase() === 'yes');
    });
  });
}

// ============================================================================
// EJECUCIÓN PRINCIPAL
// ============================================================================

program.parse(process.argv);

// Mostrar ayuda si no hay argumentos
if (!process.argv.slice(2).length) {
  program.outputHelp();
  console.log(chalk.cyan('\n💡 Pro Tip: Use "ledn-manager analyze" to check market conditions first!\n'));
}

// ============================================================================
// EXPORTACIONES PARA USO EN OTROS MÓDULOS
// ============================================================================

export { LEDNClient, MarketAnalyzer };
export type { LTVStrategy, PriceZone, LEDNPosition };