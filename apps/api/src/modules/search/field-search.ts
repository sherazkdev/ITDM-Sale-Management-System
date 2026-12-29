import { Prisma } from "@prisma/client";

/** Escape LIKE wildcards: user text is always a bound parameter. */
export function searchPattern(value: string) {
  return `%${value.replace(/[\\%_]/g, "\\$&")}%`;
}
export function employeeSearchPredicate(search: string, field: string, personal: boolean): Prisma.Sql {
  const pattern = searchPattern(search);
  const digits = /^\+?[0-9\s().-]+$/.test(search) ? search.replace(/[^0-9]/g, "") : "";
  const phone = digits ? Prisma.sql`(regexp_replace(coalesce(official_phone, ''), '[^0-9]', '', 'g') LIKE ${`%${digits}%`} OR regexp_replace(coalesce(contact_number, ''), '[^0-9]', '', 'g') LIKE ${`%${digits}%`})` : Prisma.sql`FALSE`;
  const fields: Record<string, Prisma.Sql> = {
    fullName: Prisma.sql`full_name ILIKE ${pattern}`,
    employeeNumber: Prisma.sql`employee_number ILIKE ${pattern}`,
    phone,
    email: Prisma.sql`(official_email ILIKE ${pattern} OR email ILIKE ${pattern})`,
    cnicNumber: personal ? Prisma.sql`cnic_number = ${digits}` : Prisma.sql`FALSE`,
  };
  if (field === "nameOrId") return Prisma.sql`(full_name ILIKE ${pattern} OR employee_number ILIKE ${pattern})`;
  if (field !== "all") return fields[field] ?? Prisma.sql`FALSE`;
  return Prisma.sql`(${Prisma.join(Object.values(fields), ' OR ')})`;
}
