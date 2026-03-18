// app/api/poll-braiins/route.ts
// Cron endpoint: se ejecuta cada 1-2 minutos (configurado en vercel.json)
// 1. Consulta settings y mercado de Braiins
// 2. Evalúa si hay oportunidad de arbitraje (precio ask atractivo vs break-even)
// 3. Si hay oportunidad → coloca bid automático (con límites de seguridad)
// 4. Actualiza estado global (Vercel KV)
// 5. Devuelve reporte para dashboard o alertas

import { NextResponse } from 'next/server';
import { braiins } from '@/lib/clients/braiins.client';
import { stateService } from '@/lib/services/state.service';

export const dynamic = 'force-dynamic'; // Forza ejecución en cada invocación (necesario para cron)

export async function GET() {
  try {
    // 1. Obtener configuración actual del mercado Braiins
    const settings = await braiins.getSettings();

    // 2. Obtener estado actual (exposición, bids activos, último bid, etc.)
    const state = await stateService.getState();

    // 3. Lógica simple de detección de oportunidad (placeholder - mejorar mañana)
    // Ejemplo: si el precio de mercado (best ask) está por debajo de nuestro umbral break-even
    const BREAK_EVEN_SAT_PER_UNIT = 35000; // Ajustar según tu cálculo real (dificultad + fees + pool)
    const OPPORTUNITY_THRESHOLD = BREAK_EVEN_SAT_PER_UNIT * 0.85; // 15% de margen de seguridad

    // Suponemos que obtienes bestAsk desde otro endpoint o scraping (por ahora placeholder)
    const currentBestAsk = 32000; // ← Reemplazar con llamada real a /spot/market o similar

    const hasOpportunity = currentBestAsk <= OPPORTUNITY_THRESHOLD;

    const report: any = {
      polledAt: new Date().toISOString(),
      marketUnit: settings.hr_unit,
      currentBestAsk: currentBestAsk,
      breakEvenThreshold: BREAK_EVEN_SAT_PER_UNIT,
      opportunityFound: hasOpportunity,
      currentExposureSat: state.exposure,
      activeBidsCount: Object.keys(state.activeBids || {}).length,
      autoBidPlaced: null, // Initialize to null
      autoBidSkipped: null // Initialize to null
    };

    // 4. Si hay oportunidad → colocar bid automático (con safeguards)
    let bidResult = null;
    if (hasOpportunity) {
      // Safeguard 1: No más de 1 bid automático por hora
      const lastAutoBid = state.lastAutoBid ? new Date(state.lastAutoBid) : null;
      const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
      if (lastAutoBid && lastAutoBid > oneHourAgo) {
        report.autoBidSkipped = 'Cooldown: last auto bid < 1 hour ago';
      } else {
        // Safeguard 2: Límite de exposición total (ej. max 0.005 BTC por auto-bid)
        const maxAutoAmountSat = 500_000; // 0.005 BTC
        const remainingExposure = 1_000_000 - state.exposure; // Max total 0.01 BTC
        const bidAmountSat = Math.min(maxAutoAmountSat, remainingExposure, 100_000); // Mínimo razonable

        if (bidAmountSat >= 10000) {
          bidResult = await braiins.placeBid({
            cl_order_id: `AUTO-${Date.now()}`,
            dest_upstream: {
              url: 'stratum+tcp://mining.aureo.io:443', // ← TU pool real
              identity: `auto-worker-${Date.now()}`
            },
            speed_limit_ph: 0.5, // 500 TH/s - conservador para pruebas
            amount_sat: bidAmountSat,
            price_sat: Math.floor(currentBestAsk * 1.05), // 5% por encima del ask para asegurar fill
            memo: 'Auto poll opportunity - arbitrage test'
          });

          if (bidResult && bidResult.order_id) {
            const bid = await stateService.addBid({
              braiinsOrderId: bidResult.order_id,
              amount: bidAmountSat,
              price: currentBestAsk,
              priority: 'Standard',
              hashrate: 0.5,
              metadata: {
                cl_order_id: bidResult.cl_order_id,
                strategy: 'auto_opportunity'
              }
            });

            await stateService.updateState({
              lastAutoBid: new Date().toISOString()
            });

            // The following lines were incorrectly placed from state.service.ts
            // await this.logEvent('profit_recorded', {
            //   bidId,
            //   profit,
            //   totalProfit: state.totalProfit + profit
            // }, 'info');

            report.autoBidPlaced = {
              id: bid.id,
              braiinsOrderId: bid.braiinsOrderId,
              amountSat: bidAmountSat,
              priceSat: currentBestAsk
            };
          }
        } else {
          report.autoBidSkipped = 'Insufficient remaining exposure';
        }
      }
    }

    // 5. Respuesta limpia para dashboard o logs
    return NextResponse.json({
      success: true,
      ...report,
      bidResult: bidResult ? { id: bidResult.order_id } : null // Corrected bidResult reference
    }, { status: 200 });

  } catch (err: any) {
    console.error('[poll-braiins] Error:', err);
    const errorMessage = err.response?.data?.message || err.message || 'Unknown error';
    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: err.response?.status || 500 }
    );
  }
}