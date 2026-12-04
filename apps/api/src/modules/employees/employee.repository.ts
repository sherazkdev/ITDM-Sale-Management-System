import type { Prisma, PrismaClient } from "@prisma/client";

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

  update(employeeId: bigint, data: Prisma.EmployeeUpdateInput) {
    return this.prisma.employee.update({ where: { employeeId }, data });
  }

  deactivate(employeeId: bigint) {
    return this.prisma.employee.update({
      where: { employeeId },
      data: { isActive: false },
    });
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
