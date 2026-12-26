/** Display digits without changing the persisted CNIC. Partial input keeps its trailing separator. */
export function formatEmployeeCnic(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 13);
  if (digits.length < 5) return digits;
  if (digits.length < 12) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  return `${digits.slice(0, 5)}-${digits.slice(5, 12)}-${digits.slice(12)}`;
}
