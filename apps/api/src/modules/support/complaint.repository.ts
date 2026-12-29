import { Prisma } from "@prisma/client";

const employeeIdentity = { employeeId: true, employeeNumber: true, fullName: true } as const;

export function complaintRelations(includeContact: boolean) {
  return {
    requester: {
      select: {
        ...employeeIdentity,
        officialPhone: includeContact,
        contactNumber: includeContact,
      },
    },
    assignee: { select: employeeIdentity },
    department: { select: { departmentId: true, departmentName: true } },
  } satisfies Prisma.SupportComplaintInclude;
}

export const complaintProgressRelation = {
  orderBy: [{ progressDate: "asc" }, { progressId: "asc" }],
} satisfies Prisma.SupportComplaint$progressArgs;

export function complaintSearch(search: string): Prisma.SupportComplaintWhereInput {
  if (!search) return {};
  const matches = { contains: search, mode: "insensitive" } as const;
  return {
    OR: [
      { complaintNumber: matches },
      { complaintType: matches },
      { requester: { fullName: matches } },
      { requester: { employeeNumber: matches } },
    ],
  };
}
