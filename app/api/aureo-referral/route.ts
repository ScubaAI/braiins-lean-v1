// app/api/aureo-referral/route.ts
// Endpoint para generar links de referido de Aureo Bitcoin
// Uso: POST { referrer: "scubapav" } → devuelve link personalizado + info de comisión
// Ideal para bots, partners o clientes automáticos que generen volumen programático

import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { referrer } = body;

    // Validación básica
    if (!referrer || typeof referrer !== 'string' || referrer.trim().length < 3) {
      return NextResponse.json(
        { success: false, error: 'Referrer must be a valid string (min 3 chars)' },
        { status: 400 }
      );
    }

    // Normalizamos el referrer (minúsculas, sin espacios extra)
    const cleanReferrer = referrer.trim().toLowerCase();

    // Generamos el link de referido (ajusta el dominio si Aureo cambia)
    const referralLink = `https://aureobitcoin.com/ref/${cleanReferrer}`;

    // Respuesta profesional para CEO / partners
    return NextResponse.json({
      success: true,
      referrer: cleanReferrer,
      referralLink,
      commissionInfo: {
        rate: '50%',
        description: 'Commission on all purchases made through this referral link',
        estimatedModel: '50% of net revenue contribution after processing costs',
        targetUseCase: 'Automated arbitrage bots generating 24/7 volume (no human CAC)',
        note: 'Programmatic clients (bots) qualify as long as volume is real and compliant with terms. Ready to discuss API/OTC integration for high-volume automated flows.'
      },
      generatedAt: new Date().toISOString()
    }, { status: 200 });

  } catch (error) {
    console.error('Error generating Aureo referral:', error);
    return NextResponse.json(
      { success: false, error: 'Internal server error' },
      { status: 500 }
    );
  }
}

// Opcional: GET para documentación o testing rápido
export async function GET() {
  return NextResponse.json({
    endpoint: 'POST /api/aureo-referral',
    exampleBody: { referrer: 'scubapav' },
    description: 'Generates personalized Aureo Bitcoin referral links for automated volume partners',
    commission: '50% on referred purchases (as per Aureo affiliate program)',
    contact: 'Ready for partnership discussion – OTC/API for programmatic BTC/MXN volume'
  });
}