import { apiJson, publicJson } from './client';
import { credentialsSchema, type Credentials } from '../auth/credentials';

export interface PhoneCheckResponse {
  exists: boolean;
  phone: string;
  message: string;
}

export interface EmailRegisterInput {
  phone: string;
  email: string;
  password: string;
  fullName?: string;
}

export interface EmailLoginInput {
  email: string;
  password: string;
}

export interface RoleSelectionPayload {
  role: 'CUSTOMER' | 'WORKER';
  browseReady?: boolean;
  state?: string;
  district?: string;
  city?: string;
  postalCode?: string;
}

export async function checkPhoneAvailability(
  phone: string,
): Promise<PhoneCheckResponse> {
  return publicJson<PhoneCheckResponse>(
    '/api/v1/auth/check-phone',
    { phone },
    60_000,
  );
}

export async function registerWithEmail(
  input: EmailRegisterInput,
): Promise<Credentials> {
  const payload = await publicJson<unknown>(
    '/api/v1/auth/register/email',
    {
      phone: input.phone,
      email: input.email.trim().toLowerCase(),
      password: input.password,
      ...(input.fullName?.trim() ? { fullName: input.fullName.trim() } : {}),
    },
    60_000,
  );
  return credentialsSchema.parse(payload);
}

export async function loginWithEmail(
  input: EmailLoginInput,
): Promise<Credentials> {
  const payload = await publicJson<unknown>(
    '/api/v1/auth/login/email',
    {
      email: input.email.trim().toLowerCase(),
      password: input.password,
    },
    60_000,
  );
  return credentialsSchema.parse(payload);
}

export async function selectOnboardingRole(
  payload: RoleSelectionPayload,
): Promise<void> {
  await apiJson('/api/v1/users/me/roles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
