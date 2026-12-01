export const ENV = process.env.APP_ENV || "development";
export const MODULES = {
  licenses: { required: true, env: ["development", "staging", "production"], path: "../modules/licenses/index.mjs", fallback: () => ({}) },
  streamTokens: { required: false, env: ["staging", "production"], path: "../modules/stream-tokens/index.mjs", fallback: () => ({ issueStreamToken: () => null }) },
  payments: { required: false, env: ["staging", "production"], path: "../modules/payments/index.mjs", fallback: () => ({ confirmPayment: async (ref) => ({ ref, status: "fallback" }) }) }
};
