export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function normalizeRegisterNumber(registerNumber: string): string {
  return registerNumber.trim().toUpperCase();
}
