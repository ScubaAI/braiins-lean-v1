import { NextResponse } from 'next/server';
import { stateService } from '@/lib/services/state.service';
import { braiins } from '@/lib/clients/braiins.client';
import { btcpay } from '@/lib/clients/btcpay.client';

// ============================================================================
// CRON: Actualizar estadísticas del dashboard
// Ejecución: Cada 15 minutos
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

export async function GET() {
  console.log('📊 Updating dashboard statistics');

  try {
    const state = await stateService.getState();
    
    // Obtener datos en paralelo
    const [activeOrders, poolStats, settlementStats] = await Promise.all([
      braiins.getActiveOrders().catch(() => []),
      braiins.getPoolStats().catch(() => null),
      btcpay.getSettlementStats().catch(() => null)
    ]);

    // Actualizar bids activas con datos de Braiins (Type casting for compatibility)
    const bidUpdates = [];
    for (const order of activeOrders) {
      const existingBid = Object.values(state.activeBids).find(
        b => b.braiinsOrderId === order.order_id
      );
      
      if (existingBid) {
        bidUpdates.push(stateService.updateBid(existingBid.id, {
          status: order.status as any,
          completedBlocks: order.completed_blocks,
          profitGenerated: order.estimated_profit_sat / 100000000 // SAT to BTC
        }));
      }
    }

    // Wait for all bid updates to complete
    await Promise.all(bidUpdates);

    // Calcular métricas actualizadas
    const activeBidsList = await stateService.getActiveBids();
    
    const totalHashrate = activeBidsList
      .filter(b => b.status === 'active')
      .reduce((sum, b) => sum + (b.hashrate || 0), 0);
    
    const pendingProfit = activeBidsList
      .filter(b => b.status === 'active')
      .reduce((sum, b) => sum + (b.profitGenerated || 0), 0);

    // Actualizar estado
    await stateService.updateState({
      totalHashrate,
      stats: {
        totalOrders: state.stats.totalOrders,
        successRate: calculateSuccessRate(state),
        avgMatchingTime: state.stats.avgMatchingTime,
        avgProfitPerOrder: state.totalProfit / Math.max(state.stats.totalOrders, 1),
        last24h: {
          orders: activeOrders.length,
          profit: pendingProfit,
          hashrate: totalHashrate
        }
      }
    });

    return NextResponse.json({
      status: 'completed',
      timestamp: new Date().toISOString(),
      metrics: {
        totalHashrate,
        activeBidsCount: activeBidsList.length,
        pendingProfit,
        poolHashrate: poolStats?.total_hashrate_ph,
        totalSettled: settlementStats?.totalSettledBTC
      }
    });

  } catch (error: any) {
    console.error('Stats update failed:', error);
    
    return NextResponse.json({
      status: 'failed',
      error: error.message
    }, { status: 500 });
  }
}

/**
 * Calcula la tasa de éxito basada en órdenes completadas
 */
function calculateSuccessRate(state: any): number {
  if (state.stats.totalOrders === 0) return 100;
  
  const completed = Object.values(state.activeBids).filter(
    (b: any) => b.status === 'completed'
  ).length;
  
  return (completed / state.stats.totalOrders) * 100;
}
