import { NextResponse } from 'next/server';
import { braiins } from '@/lib/clients/braiins.client';
import { stateService } from '@/lib/services/state.service';
import { btcpay } from '@/lib/clients/btcpay.client';

// ============================================================================
// CRON: Poll Braiins para oportunidades de spot mining
// Ejecución: Cada 2 minutos
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 60; // 60 segundos máximo

export async function GET() {
  const startTime = Date.now();
  const correlationId = `cron-${Date.now()}-${Math.random().toString(36).substring(7)}`;
  
  console.log(`[${correlationId}] 🤖 Starting Braiins polling cron`);

  try {
    // 1. Verificar salud de APIs
    const [braiinsHealth, btcpayHealth] = await Promise.allSettled([
      braiins.healthCheck(),
      btcpay.healthCheck()
    ]);

    if (braiinsHealth.status === 'rejected' || btcpayHealth.status === 'rejected') {
      console.warn(`[${correlationId}] ⚠️ API health check warnings:`, {
        braiins: braiinsHealth.status,
        btcpay: btcpayHealth.status
      });
    }

    // 2. Obtener estado actual
    const state = await stateService.getState();
    
    // 3. Obtener settings de Braiins
    const settings = await braiins.getSettings(true); // Forzar refresh
    
    if (settings.market_status !== 'open') {
      console.log(`[${correlationId}] ⏸️ Market is ${settings.market_status}, skipping bids`);
      return NextResponse.json({
        correlationId,
        status: 'skipped',
        reason: `market_${settings.market_status}`,
        nextMaintenance: settings.next_maintenance
      });
    }

    // 4. Analizar oportunidades
    const opportunities = await analyzeOpportunities(state, settings);
    
    // 5. Ejecutar bids si hay oportunidades
    const results = [];
    for (const opp of opportunities) {
      try {
        const bid = await braiins.placeBid({
          cl_order_id: `BL-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          dest_upstream: {
            url: process.env.BRAIINS_POOL_URL!,
            identity: process.env.BRAIINS_WORKER_ID!
          },
          speed_limit_ph: opp.speed,
          amount_sat: opp.amount,
          price_sat: opp.price,
          memo: `Auto-bid from cron ${correlationId}`
        });

        // Guardar en estado
        await stateService.addBid({
          amount: opp.amount,
          price: opp.price,
          priority: opp.priority as 'High' | 'Standard' | 'Low',
          braiinsOrderId: bid.order_id,
          hashrate: opp.speed,
          metadata: {
            correlationId,
            strategy: opp.strategy
          }
        });

        results.push({
          success: true,
          bidId: bid.order_id,
          amount: opp.amount
        });

        console.log(`[${correlationId}] ✅ Bid placed: ${bid.order_id} for ${opp.amount} SAT`);

      } catch (error: any) {
        console.error(`[${correlationId}] ❌ Bid failed:`, error);
        results.push({
          success: false,
          error: error.message,
          amount: opp.amount
        });
      }
    }

    // 6. Actualizar estadísticas
    const executionTime = Date.now() - startTime;
    
    await stateService.logEvent('system_start', {
      correlationId,
      executionTime,
      opportunitiesFound: opportunities.length,
      bidsPlaced: results.filter(r => r.success).length,
      timestamp: new Date().toISOString()
    }, 'info');

    // 7. Retornar resultado
    return NextResponse.json({
      correlationId,
      status: 'completed',
      executionTime,
      opportunities: opportunities.length,
      results,
      nextRun: new Date(Date.now() + 120000).toISOString() // +2 minutos
    });

  } catch (error: any) {
    console.error(`[${correlationId}] 💥 Cron failed:`, error);
    
    await stateService.logEvent('system_error', {
      correlationId,
      error: error.message,
      timestamp: new Date().toISOString()
    }, 'error');

    return NextResponse.json({
      correlationId,
      status: 'failed',
      error: error.message
    }, { status: 500 });
  }
}

/**
 * Analiza oportunidades de bidding basado en estado actual y settings
 */
async function analyzeOpportunities(state: any, settings: any) {
  const opportunities = [];
  
  // Estrategia: si profit es bajo, buscar bids agresivos
  if (state.totalProfit < 0.1) {
    opportunities.push({
      speed: 100, // TH/s
      amount: 50000, // SAT
      price: settings.min_price_sat + 5,
      priority: 'High',
      strategy: 'aggressive_acquisition'
    });
  }
  
  // Estrategia: mantener exposición estable
  if (state.exposure < 2.0) {
    opportunities.push({
      speed: 50,
      amount: 25000,
      price: settings.min_price_sat + 2,
      priority: 'Standard',
      strategy: 'maintain_exposure'
    });
  }
  
  return opportunities;
}
