import { MercadoPagoConfig, Preference } from 'mercadopago';
import { NextResponse } from 'next/server';

const client = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
  options: { timeout: 5000 }
});

export async function POST(request) {
  try {
    const body = await request.json();
    const preference = new Preference(client);
    
    const resposta = await preference.create({
      body: {
        items: body.items,
        back_urls: {
          success: process.env.NEXT_PUBLIC_URL + '/sucesso',
          failure: process.env.NEXT_PUBLIC_URL + '/falha',
          pending: process.env.NEXT_PUBLIC_URL + '/pendente'
        },
        auto_return: 'approved',
      }
    });

    return NextResponse.json({ id: resposta.id });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
