// app/api/manual-bid/route.ts
// Endpoint para colocar una orden de compra (bid) manual en Braiins Hashpower Spot Market
// Uso: POST { amount: number (satoshis), price: number (sat por unidad según /spot/settings) }
// Devuelve el resultado del bid o error claro
// Ideal para dashboard semi-manual o pruebas antes de automatizar el loop completo

import { NextResponse } from 'next/server';
import { braiins } from '@/lib/clients/braiins.client';
import { stateService } from '@/lib/services/state.service';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { amount, price } = body;

    // Validaciones estrictas para evitar bids inválidos
    if (typeof price !== 'number' || price <= 0) {
      return NextResponse.json(
        { success: false, error: 'Price must be a positive number (sat per unit)' },
        { status: 400 }
      );
    }

    if (typeof amount !== 'number' || amount < 10000) {
      return NextResponse.json(
        { success: false, error: 'Amount must be at least 10,000 satoshis (0.0001 BTC)' },
        { status: 400 }
      );
    }

    // Obtener estado actual (exposición, bids activos, etc.)
    const state = await stateService.getState();

    // Límite de exposición de seguridad (ejemplo: no más de 0.01 BTC total expuesto)
    const maxExposureSat = 1_000_000; // 0.01 BTC - ajustar según política
    if (state.exposure + amount > maxExposureSat) {
      return NextResponse.json(
        {
          success: false,
          error: `Exposure limit exceeded. Current: ${state.exposure} sat, requested: ${amount} sat, max allowed: ${maxExposureSat} sat`
        },
        { status: 403 }
      );
    }

    // Colocar el bid real en Braiins
    const bidResult = await braiins.placeBid({
      cl_order_id: `MAN-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, // ID único
      dest_upstream: {
        url: 'stratum+tcp://mining.aureo.io:443', // ← Cambia a tu pool real si no es Aureo
        identity: 'manual-worker-' + Date.now() // Worker único por bid manual
      },
      speed_limit_ph: 1, // 1 PH/s como default seguro para pruebas - ajustar
      amount_sat: Math.floor(amount), // Aseguramos entero
      price_sat: Math.floor(price),   // Aseguramos entero (Braiins espera enteros)
      memo: 'Manual bid from dashboard - arbitrage test'
    });

    // Si el bid se creó correctamente, actualizamos estado
    if (bidResult && bidResult.order_id) {
      const bid = await stateService.addBid({
        braiinsOrderId: bidResult.order_id,
        amount: amount,
        price: price,
        priority: 'Standard',
        hashrate: 1, // speed_limit_ph
        metadata: {
          cl_order_id: bidResult.cl_order_id,
          memo: 'Manual bid from dashboard - arbitrage test'
        }
      });

      return NextResponse.json({
        success: true,
        message: 'Bid placed successfully',
        bid: {
          id: bid.id,
          braiinsOrderId: bid.braiinsOrderId,
          amount: bid.amount,
          price: bid.price,
          status: bid.status
        },
        newExposure: (await stateService.getState()).exposure
      }, { status: 200 });
    }

    // Fallback si Braiins no devuelve ID válido
    return NextResponse.json(
      { success: false, error: 'Bid placed but no valid ID returned from Braiins' },
      { status: 502 }
    );

  } catch (err: any) {
    console.error('[manual-bid] Error:', err);

    const errorMessage = err.response?.data?.message || err.message || 'Unknown error';
    const statusCode = err.response?.status || 500;

    return NextResponse.json(
      { success: false, error: errorMessage },
      { status: statusCode }
    );
  }
}