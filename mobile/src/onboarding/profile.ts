export type ProfileRole = 'CUSTOMER' | 'WORKER';
export type ProfileData = {
  fullName: string;
  customerType: string;
  companyName: string;
  workerType: string;
  profilePhotoUrl: string;
  tradeId: string | null;
  skillIds: string[];
  experienceYears: number | null;
  state: string;
  district: string;
  city: string;
  postalCode: string;
  availability: string;
  teamName: string;
  teamSize: number | null;
};
export type Draft = {
  role: ProfileRole | null;
  state: string;
  step: number;
  data: Partial<ProfileData>;
};
export type Catalogue = {
  customerTypes: { code: string; name: string }[];
  trades: {
    id: string;
    code: string;
    name: string;
    skills: { id: string; name: string }[];
  }[];
};
export const emptyProfile: ProfileData = {
  fullName: '',
  customerType: '',
  companyName: '',
  workerType: 'INDIVIDUAL',
  profilePhotoUrl: '',
  tradeId: null,
  skillIds: [],
  experienceYears: null,
  state: '',
  district: '',
  city: '',
  postalCode: '',
  availability: 'AVAILABLE',
  teamName: '',
  teamSize: null,
};

const UPLOADED_MEDIA_PATH_RE =
  /^\/api\/v1\/media\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/;

export function isValidProfilePhotoValue(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed) return true;
  return (
    /^https:\/\/[^/\s]+\/.+/.test(trimmed) ||
    UPLOADED_MEDIA_PATH_RE.test(trimmed)
  );
}

export function hydrateProfile(value: Partial<ProfileData>): ProfileData {
  const data = { ...emptyProfile };
  for (const key of Object.keys(data) as (keyof ProfileData)[])
    if (value[key] !== null && value[key] !== undefined)
      Object.assign(data, { [key]: value[key] });
  return data;
}

export type WorkerFieldErrors = Partial<
  Record<
    | 'fullName'
    | 'workerType'
    | 'teamName'
    | 'teamSize'
    | 'profilePhotoUrl'
    | 'tradeId'
    | 'skillIds'
    | 'experienceYears'
    | 'state'
    | 'district'
    | 'city'
    | 'postalCode'
    | 'availability',
    string
  >
>;

export function validateWorkerFieldErrors(
  data: ProfileData,
  upToStep: 1 | 2 | 3,
): WorkerFieldErrors {
  const errors: WorkerFieldErrors = {};
  if (upToStep >= 1) {
    if (!data.fullName.trim()) {
      errors.fullName = 'Enter your full name.';
    } else if (data.fullName.length > 120) {
      errors.fullName = 'Full name must be 120 characters or less.';
    }
    if (!['INDIVIDUAL', 'TEAM'].includes(data.workerType)) {
      errors.workerType = 'Choose Individual or Team.';
    }
    if (data.workerType === 'TEAM') {
      if (!data.teamName.trim()) {
        errors.teamName = 'Enter your team name.';
      } else if (data.teamName.length > 120) {
        errors.teamName = 'Team name must be 120 characters or less.';
      }
      if (
        !Number.isInteger(data.teamSize) ||
        data.teamSize! < 2 ||
        data.teamSize! > 1000
      ) {
        errors.teamSize = 'Enter a team size between 2 and 1000.';
      }
    }
    if (!isValidProfilePhotoValue(data.profilePhotoUrl)) {
      errors.profilePhotoUrl = 'Upload a valid profile photo, or remove it.';
    }
  }
  if (upToStep >= 2) {
    if (!data.tradeId) {
      errors.tradeId = 'Select your primary trade.';
    }
    if (!data.skillIds.length) {
      errors.skillIds = 'Select at least one skill.';
    }
    if (
      !Number.isInteger(data.experienceYears) ||
      data.experienceYears! < 0 ||
      data.experienceYears! > 80
    ) {
      errors.experienceYears =
        'Enter years of experience between 0 and 80 years.';
    }
  }
  if (upToStep >= 3) {
    if (!data.state.trim()) errors.state = 'Choose your state.';
    if (!data.district.trim()) errors.district = 'Enter your district.';
    if (!data.city.trim()) errors.city = 'Enter your city or town.';
    if (!/^[1-9][0-9]{5}$/.test(data.postalCode)) {
      errors.postalCode = 'Enter a valid 6-digit PIN code.';
    }
    if (!['AVAILABLE', 'BUSY', 'UNAVAILABLE'].includes(data.availability)) {
      errors.availability = 'Choose your availability status.';
    }
  }
  return errors;
}

export function validateStep(
  data: ProfileData,
  role: ProfileRole,
  step: number,
): string | null {
  if (step >= 1) {
    if (!data.fullName.trim() || data.fullName.length > 120)
      return 'Enter your full name (up to 120 characters).';
    if (role === 'CUSTOMER' && !data.customerType)
      return 'Choose your customer type.';
    if (role === 'WORKER') {
      if (!['INDIVIDUAL', 'TEAM'].includes(data.workerType))
        return 'Choose individual or team.';
      if (
        data.workerType === 'TEAM' &&
        (!data.teamName.trim() ||
          !Number.isInteger(data.teamSize) ||
          data.teamSize! < 2 ||
          data.teamSize! > 1000)
      )
        return 'Enter your team name and a team size between 2 and 1000.';
      if (!isValidProfilePhotoValue(data.profilePhotoUrl))
        return 'Upload a valid profile photo, or leave it blank.';
    }
  }
  if (
    role === 'WORKER' &&
    step >= 2 &&
    (!data.tradeId ||
      !data.skillIds.length ||
      !Number.isInteger(data.experienceYears) ||
      data.experienceYears! < 0 ||
      data.experienceYears! > 80)
  )
    return 'Select your trade, at least one skill, and experience from 0 to 80 years.';
  if (step >= (role === 'CUSTOMER' ? 2 : 3)) {
    if (
      !data.state.trim() ||
      !data.district.trim() ||
      !data.city.trim() ||
      !/^[1-9][0-9]{5}$/.test(data.postalCode)
    )
      return 'Choose your state and enter your district, city, and a valid six-digit postal code.';
    if (
      role === 'WORKER' &&
      !['AVAILABLE', 'BUSY', 'UNAVAILABLE'].includes(data.availability)
    )
      return 'Choose your availability.';
  }
  return null;
}
