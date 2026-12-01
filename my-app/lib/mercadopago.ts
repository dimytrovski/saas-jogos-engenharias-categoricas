import { MercadoPagoConfig } from "mercadopago";

const accessToken = process.env.MERCADO_PAGO_ACCESS_TOKEN;

if (!accessToken) {
  throw new Error("A variável de ambiente MERCADO_PAGO_ACCESS_TOKEN não está definida.");
}

export const mpClient = new MercadoPagoConfig({
  accessToken,
});
