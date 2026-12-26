import { Prisma, type PrismaClient } from "@prisma/client";

import { employeeSearchPredicate } from "../search/field-search.js";

export class EmployeeRepository {
  constructor(private readonly prisma: PrismaClient) {}

  create(data: Prisma.EmployeeUncheckedCreateInput) {
    return this.prisma.employee.create({ data: { ...data, isActive: true } });
  }

  findById(employeeId: bigint) {
    return this.prisma.employee.findUnique({ where: { employeeId } });
  }

  findByEmployeeNumber(employeeNumber: string) {
    return this.prisma.employee.findFirst({
      where: { employeeNumber: { equals: employeeNumber, mode: "insensitive" } },
    });
  }

  findByCnicNumber(cnicNumber: string) {
    return this.prisma.employee.findUnique({ where: { cnicNumber } });
  }

  update(employeeId: bigint, data: Prisma.EmployeeUncheckedUpdateInput, client: Prisma.TransactionClient) {
    return client.employee.update({ where: { employeeId }, data });
  }

  deactivate(employeeId: bigint) {
    return this.prisma.employee.update({
      where: { employeeId },
      data: { isActive: false },
    });
  }

  async search(search: string, field: string, personal: boolean, page: number, pageSize: number) {
    const predicate = employeeSearchPredicate(search, field, personal);
    const [ids, counts] = await this.prisma.$transaction([
      this.prisma.$queryRaw<{ employee_id: bigint }[]>(Prisma.sql`SELECT employee_id FROM employees WHERE ${predicate} ORDER BY lower(full_name), employee_id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`),
      this.prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT count(*) AS total FROM employees WHERE ${predicate}`),
    ]);
    const rows = await this.prisma.employee.findMany({ where: { employeeId: { in: ids.map(x => x.employee_id) } } });
    return { items: ids.map(x => rows.find(r => r.employeeId === x.employee_id)!), total: Number(counts[0]?.total ?? 0) };
  }

  lookup(search: string) {
    return this.prisma.employee.findMany({
      where: {
        isActive: true,
        OR: [
          { employeeNumber: { contains: search, mode: "insensitive" } },
          { fullName: { contains: search, mode: "insensitive" } },
        ],
      },
      select: {
        employeeId: true,
        employeeNumber: true,
        fullName: true,
        department: true,
      },
      orderBy: [{ employeeNumber: "asc" }],
      take: 20,
    });
  }
}
