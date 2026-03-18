import { NextResponse } from 'next/server';
import { braiins } from '@/lib/clients/braiins.client';
import { btcpay } from '@/lib/clients/btcpay.client';
import { stateService } from '@/lib/services/state.service';

// ============================================================================
// CRON: Health check del sistema
// Ejecución: Cada 6 horas
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function GET() {
  console.log('🏥 Running system health check');

  const results: any = {
    timestamp: new Date().toISOString(),
    services: {},
    warnings: [],
    errors: []
  };

  // Verificar Braiins
  try {
    const settings = await braiins.getSettings(true);
    results.services.braiins = {
      status: 'healthy',
      marketStatus: settings.market_status,
      nextMaintenance: settings.next_maintenance
    };
  } catch (error: any) {
    results.services.braiins = {
      status: 'unhealthy',
      error: error.message
    };
    results.errors.push('Braiins API is not responding');
  }

  // Verificar BTCPay
  try {
    const health = await btcpay.healthCheck();
    const stats = await btcpay.getSettlementStats();
    
    results.services.btcpay = {
      status: health ? 'healthy' : 'unhealthy',
      totalSettled: stats.totalSettledBTC,
      pendingInvoices: stats.totalInvoices - stats.currentPeriodInvoices
    };
  } catch (error: any) {
    results.services.btcpay = {
      status: 'unhealthy',
      error: error.message
    };
    results.errors.push('BTCPay Server is not responding');
  }

  // Verificar Vercel KV
  try {
    const state = await stateService.getState();
    results.services.kv = {
      status: 'healthy',
      stateVersion: state.version,
      activeBids: Object.keys(state.activeBids).length
    };
  } catch (error: any) {
    results.services.kv = {
      status: 'unhealthy',
      error: error.message
    };
    results.errors.push('Vercel KV is not accessible');
  }

  // Verificar variables de entorno
  const requiredEnvVars = [
    'BRAIINS_API_KEY',
    'BTCPAY_API_KEY',
    'BTCPAY_STORE_ID',
    'LEDN_API_KEY',
    'KV_URL'
  ];

  for (const envVar of requiredEnvVars) {
    if (!process.env[envVar]) {
      results.warnings.push(`Missing environment variable: ${envVar}`);
    }
  }

  // Determinar estado general
  results.overall = results.errors.length === 0 ? 'healthy' : 'degraded';
  
  if (results.errors.length > 0) {
    results.overall = 'unhealthy';
  } else if (results.warnings.length > 0) {
    results.overall = 'degraded';
  }

  // Log del health check
  console.log('Health check results:', {
    overall: results.overall,
    errors: results.errors.length,
    warnings: results.warnings.length
  });

  // Si hay errores graves, notificar (podría integrarse con Slack/Telegram)
  if (results.overall === 'unhealthy') {
    console.error('🚨 CRITICAL: System health check failed!', results.errors);
    // Aquí se podría enviar alerta por email/Slack/Telegram
  }

  return NextResponse.json(results);
}
