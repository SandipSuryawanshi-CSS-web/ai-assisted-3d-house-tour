import type { Backend } from './backend';
import { LocalBackend } from './localBackend';
import { SupabaseBackend } from './supabaseBackend';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;
const configured = !!url && !!key && !url.includes('your-project-ref') && !key.startsWith('replace-with');

export const backend: Backend = configured ? new SupabaseBackend(url!, key!) : new LocalBackend();
export const APP_NAME = (import.meta.env.VITE_APP_NAME as string | undefined) ?? '3D House Tour Studio';
export * from './backend';
