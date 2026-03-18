import { NextResponse } from 'next/server';
import { btcpay } from '@/lib/clients/btcpay.client';
import { stateService } from '@/lib/services/state.service';

// ============================================================================
// CRON: Verificar liquidaciones de BTCPay
// Ejecución: Cada 5 minutos
// ============================================================================

export const dynamic = 'force-dynamic';
export const maxDuration = 20;

export async function GET() {
  const correlationId = `settlement-${Date.now()}`;
  
  console.log(`[${correlationId}] 💰 Checking BTCPay settlements`);

  try {
    // Obtener facturas liquidadas en las últimas 24h
    const oneDayAgo = new Date();
    oneDayAgo.setDate(oneDayAgo.getDate() - 1);
    
    const settledInvoices = await btcpay.getSettledInvoices(oneDayAgo);
    
    console.log(`[${correlationId}] Found ${settledInvoices.length} settled invoices`);

    // Procesar cada factura
    const processed = [];
    for (const invoice of settledInvoices) {
      // Buscar bid asociada por metadata
      const orderId = invoice.metadata?.orderId;
      
      if (orderId) {
        const bid = await stateService.getBid(orderId);
        
        if (bid && bid.status !== 'completed') {
          // Actualizar bid con profit
          await stateService.recordProfit(
            orderId,
            invoice.amount
          );
          
          // Si el bid está completo, marcar como tal
          if (bid.blocks && bid.completedBlocks && bid.completedBlocks >= bid.blocks) {
            await stateService.updateBid(orderId, {
              status: 'completed',
              completedAt: new Date().toISOString()
            });
          }
          
          processed.push({
            invoiceId: invoice.id,
            orderId,
            amount: invoice.amount,
            status: 'processed'
          });
        }
      }
    }

    // Actualizar estadísticas de liquidación
    const stats = await btcpay.getSettlementStats();
    
    return NextResponse.json({
      correlationId,
      status: 'completed',
      totalInvoices: settledInvoices.length,
      processed: processed.length,
      stats: {
        totalSettledBTC: stats.totalSettledBTC,
        lastSettlement: stats.lastSettlement
      }
    });

  } catch (error: any) {
    console.error(`[${correlationId}] Settlement check failed:`, error);
    
    return NextResponse.json({
      correlationId,
      status: 'failed',
      error: error.message
    }, { status: 500 });
  }
}
