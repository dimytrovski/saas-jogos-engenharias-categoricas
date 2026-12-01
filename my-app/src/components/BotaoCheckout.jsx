'use client';
import { useState } from 'react';
import { initMercadoPago, Wallet } from '@mercadopago/sdk-react';

initMercadoPago(process.env.NEXT_PUBLIC_MP_PUBLIC_KEY, { locale: 'pt-BR' });

export default function BotaoCheckout() {
  const [preferenceId, setPreferenceId] = useState(null);
  const [carregando, setCarregando] = useState(false);

  const iniciarCheckout = async () => {
    try {
      setCarregando(true);
      const res = await fetch('/api/pagamento', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          items: [
            {
              title: 'Assinatura do SaaS',
              unit_price: 99.90,
              quantity: 1,
            }
          ],
        }),
      });

      const dados = await res.json();
      if (dados.id) {
        setPreferenceId(dados.id);
      } else {
        alert('Erro ao criar preferência de pagamento.');
      }
    } catch (error) {
      console.error('Erro na requisição:', error);
    } finally {
      setCarregando(false);
    }
  };

  return (
    <div style={{ padding: 20 }}>
      {!preferenceId ? (
        <button 
          onClick={iniciarCheckout} 
          disabled={carregando}
          style={{ padding: '10px 20px', fontSize: '16px', cursor: 'pointer' }}
        >
          {carregando ? 'Processando...' : 'Assinar Plano - Ir para Pagamento'}
        </button>
      ) : (
        <Wallet 
          initialization={{ preferenceId: preferenceId }} 
          customization={{ text: 'Pagar com Mercado Pago' }} 
        />
      )}
    </div>
  );
}
