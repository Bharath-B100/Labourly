import { apiJson } from './client';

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
  _phone: string,
): Promise<PhoneCheckResponse> {
  throw new Error(
    'Phone numbers are optional contact details, not account identifiers.',
  );
}

export async function registerWithEmail(
  _input: EmailRegisterInput,
): Promise<never> {
  throw new Error('Use Google sign-in to create a Labourly account.');
}

export async function loginWithEmail(_input: EmailLoginInput): Promise<never> {
  throw new Error('Use Google sign-in to access your Labourly account.');
}

export async function selectOnboardingRole(
  payload: RoleSelectionPayload,
): Promise<void> {
  await apiJson('/api/v1/users/me/roles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}
