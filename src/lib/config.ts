export const APP_NAME = 'Performance Evaluation App';
export const APP_VERSION = '3.0.0';
export const COMPANY = 'Seven Seven Global Services Inc.';
/** Set VITE_COMPANY_URL / VITE_GATEWAY_URL at build time. Unset → footer shows text only / gateway = demo sign-in. */
export const COMPANY_URL: string = (import.meta as any).env?.VITE_COMPANY_URL ?? '';
export const GATEWAY_URL: string = (import.meta as any).env?.VITE_GATEWAY_URL ?? '/login';
