import { MercadoPagoConfig, Preference } from 'mercadopago';

const client = new MercadoPagoConfig({
  accessToken: process.env.MP_ACCESS_TOKEN,
  options: { timeout: 5000 }
});

async function rodarTeste() {
  console.log('--- Verificando Ambiente ---');
  console.log('Public Key:', process.env.MP_PUBLIC_KEY ? 'CONFIGURADA' : 'AUSENTE');
  console.log('Access Token:', process.env.MP_ACCESS_TOKEN ? 'CONFIGURADO' : 'AUSENTE');

  if (!process.env.MP_ACCESS_TOKEN) {
    console.error('Erro: Access Token não encontrado.');
    return;
  }

  try {
    const preference = new Preference(client);
    console.log('Enviando requisição para Mercado Pago...');
    const resposta = await preference.create({
      body: {
        items: [{ title: 'Teste de Conexão', unit_price: 1.0, quantity: 1 }],
      }
    });
    console.log('SUCESSO! Preferência criada com ID:', resposta.id);
  } catch (erro) {
    console.error('FALHA NA COMUNICAÇÃO:', erro.message);
  }
}

rodarTeste();
