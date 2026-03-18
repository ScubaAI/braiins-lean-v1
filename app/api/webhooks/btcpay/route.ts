// app/api/webhooks/btcpay/route.ts
// Webhook receiver para eventos de BTCPay Server (Voltage Cloud)
// Principalmente escucha 'InvoiceSettled' para registrar revenue BTC
// Actualiza estado global (profit, exposición) y prepara para reinversión

import { NextResponse } from 'next/server';
import { stateService } from '@/lib/services/state.service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const payload = await req.json();

    // Validación básica del payload (puedes expandir con firma HMAC si configuras secret en BTCPay)
    if (!payload || !payload.type || !payload.invoiceId) {
      return NextResponse.json(
        { success: false, error: 'Invalid webhook payload' },
        { status: 400 }
      );
    }

    // Solo procesamos eventos de settlement (pago recibido y confirmado)
    if (payload.type === 'InvoiceSettled') {
      const state = await stateService.getState();

      // Extraer datos relevantes del webhook (estructura típica de BTCPay Greenfield)
      const receivedSats = Number(payload.amount) || 0; // en satoshis
      const invoiceId = payload.invoiceId;
      const settledAt = payload.settledAt || new Date().toISOString();

      // Cálculo simple de profit (puedes mejorar con fees reales, costo de hashrate, etc.)
      // Por ahora asumimos que lo recibido es profit neto (ajustar después)
      const estimatedProfitSats = receivedSats; // placeholder

      // Actualizar estado global
      const newTotalProfit = (state.totalProfit || 0) + estimatedProfitSats;
      const newExposure = Math.max(0, (state.exposure || 0) - receivedSats); // reduce exposición

      await stateService.updateState({
        totalProfit: newTotalProfit,
        exposure: newExposure,
        lastSettlement: {
          invoiceId,
          amountSats: receivedSats,
          profitSats: estimatedProfitSats,
          settledAt
        }
      });

      // Opcional: aquí puedes disparar alert (Telegram, email) o reinversión automática
      console.log(
        `[BTCPAY WEBHOOK] Invoice settled: ${invoiceId} - ${receivedSats} sats - Profit: ${estimatedProfitSats} sats`
      );

      // Respuesta rápida y exitosa (BTCPay espera 200 OK en <5s)
      return NextResponse.json({
        success: true,
        processed: true,
        invoiceId,
        amountSats: receivedSats
      }, { status: 200 });
    }

    // Otros eventos (InvoiceCreated, InvoiceExpired, etc.) → ignoramos por ahora
    return NextResponse.json({
      success: true,
      processed: false,
      reason: `Unsupported event type: ${payload.type}`
    }, { status: 200 }); // Siempre 200 para no generar reintentos infinitos

  } catch (err: any) {
    console.error('[BTCPAY WEBHOOK] Error:', err);

    // Aún devolvemos 200 para que BTCPay no reintente spam
    // (puedes cambiar a 500 si quieres reintentos, pero mejor manejar errores internamente)
    return NextResponse.json({
      success: false,
      error: 'Webhook processing failed - logged internally'
    }, { status: 200 });
  }
}