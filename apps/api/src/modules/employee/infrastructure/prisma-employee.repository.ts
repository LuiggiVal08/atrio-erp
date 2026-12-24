import { Injectable } from '@nestjs/common';

import { PrismaService } from '@/infrastructure/database/prisma.service';
import { GeoService } from '@/modules/geo/application/geo.service';

import { Department } from '../domain/department.entity';
import { Employee } from '../domain/employee.entity';
import {
  EmployeePaymentDetails,
  EmployeePaymentDetailsData,
  EmployeeRepository,
  CreateEmployeeData,
} from '../domain/employee.repository.interface';
import { SalaryHistory } from '../domain/salary-history.entity';

@Injectable()
export class PrismaEmployeeRepository implements EmployeeRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly geo?: GeoService,
  ) {}

  async create(data: CreateEmployeeData): Promise<Employee> {
    const { addressInput, address, ...fields } = data;
    const resolved = addressInput ? await this.geo!.resolve(addressInput) : null;
    try {
      return await this.prisma.$transaction(async (tx) => {
        let addressId: string | null = null;
        if (resolved && addressInput) {
          const created = await tx.address.create({
            data: {
              tenantId: data.tenantId,
              type: 'OTHER',
              country: resolved.countryIso2,
              stateCode: resolved.stateCode,
              cityId: resolved.cityId,
              state: resolved.stateName,
              city: resolved.cityName,
              addressLine: addressInput.addressLine.trim(),
              reference: addressInput.reference?.trim() || null,
              postalCode: addressInput.postalCode?.trim() || null,
              latitude: resolved.latitude,
              longitude: resolved.longitude,
              geoPrecision: resolved.geoPrecision,
              geocodedAt: resolved.geocodedAt,
            },
          });
          addressId = created.id;
        }
        return (await tx.employee.create({
          data: {
            ...fields,
            identificationType: (fields.identificationType as any) ?? null,
            address:
              address ??
              (addressInput
                ? [addressInput.addressLine.trim(), addressInput.reference?.trim()]
                    .filter(Boolean)
                    .join(', ')
                : null),
            addressId,
            hireDate: new Date(fields.hireDate),
            departmentId: fields.departmentId ?? null,
          },
        })) as any;
      });
    } catch (error: any) {
      if (error?.code === 'P2002') {
        throw new Error('Identity document already exists in this tenant');
      }
      throw error;
    }
  }

  async findById(id: string): Promise<Employee | null> {
    const record = await this.prisma.employee.findUnique({
      where: { id },
      include: { addressRef: true },
    });
    return this.toEmployee(record);
  }

  async findByTenant(tenantId: string): Promise<Employee[]> {
    const records = await this.prisma.employee.findMany({
      where: { tenantId, deletedAt: null },
      include: { addressRef: true },
    });
    return records.map((record) => this.toEmployee(record) as Employee);
  }

  private toEmployee(record: any): Employee | null {
    if (!record) return null;
    return {
      ...record,
      addressGeo: record.addressRef
        ? {
            country: record.addressRef.country,
            stateCode: record.addressRef.stateCode,
            cityId: record.addressRef.cityId,
            state: record.addressRef.state,
            city: record.addressRef.city,
            addressLine: record.addressRef.addressLine,
            reference: record.addressRef.reference,
            postalCode: record.addressRef.postalCode,
            latitude: record.addressRef.latitude ?? null,
            longitude: record.addressRef.longitude ?? null,
            geoPrecision: record.addressRef.geoPrecision ?? null,
            geocodedAt: record.addressRef.geocodedAt ?? null,
          }
        : null,
      addressRef: undefined,
    } as Employee;
  }

  async update(id: string, data: Partial<Employee>): Promise<Employee> {
    const { addressInput, address, ...fields } = data as any;
    const current = addressInput
      ? await this.prisma.employee.findUnique({
          where: { id },
          select: { tenantId: true, addressId: true },
        })
      : null;
    const updateData: any = { ...fields, address };
    if (addressInput && current) {
      const resolved = await this.geo!.resolve(addressInput);
      const created = await this.prisma.address.create({
        data: {
          tenantId: current.tenantId,
          type: 'OTHER',
          country: resolved.countryIso2,
          stateCode: resolved.stateCode,
          cityId: resolved.cityId,
          state: resolved.stateName,
          city: resolved.cityName,
          addressLine: addressInput.addressLine.trim(),
          reference: addressInput.reference?.trim() || null,
          postalCode: addressInput.postalCode?.trim() || null,
          latitude: resolved.latitude,
          longitude: resolved.longitude,
          geoPrecision: resolved.geoPrecision,
          geocodedAt: resolved.geocodedAt,
        },
      });
      updateData.addressId = created.id;
      updateData.address =
        address ??
        [addressInput.addressLine.trim(), addressInput.reference?.trim()]
          .filter(Boolean)
          .join(', ');
      if (current.addressId) {
        await this.prisma.address.update({
          where: { id: current.addressId },
          data: { deletedAt: new Date() },
        });
      }
    }
    return (await this.prisma.employee.update({ where: { id }, data: updateData })) as any;
  }

  async findPaymentDetails(
    employeeId: string,
    tenantId: string,
  ): Promise<EmployeePaymentDetails | null> {
    const record = await this.prisma.employeePaymentAccount.findFirst({
      where: {
        employeeId,
        tenantId,
        isCurrent: true,
        employee: { deletedAt: null },
      },
      select: {
        id: true,
        employeeId: true,
        method: true,
        bankName: true,
        accountType: true,
        accountNumber: true,
        mobilePaymentPhone: true,
        effectiveFrom: true,
      },
    });
    if (!record) return null;
    return {
      ...record,
      accountType: record.accountType as EmployeePaymentDetails['accountType'],
      method: record.method as EmployeePaymentDetails['method'],
    };
  }

  async savePaymentDetails(
    employeeId: string,
    tenantId: string,
    changedById: string,
    data: EmployeePaymentDetailsData,
  ): Promise<EmployeePaymentDetails | null> {
    return this.prisma.$transaction(
      async (tx) => {
        const employee = await tx.employee.findFirst({
          where: { id: employeeId, tenantId, deletedAt: null },
          select: { id: true },
        });
        if (!employee) return null;

        const now = new Date();
        await tx.employeePaymentAccount.updateMany({
          where: { employeeId, tenantId, isCurrent: true },
          data: { isCurrent: false, effectiveTo: now },
        });
        const record = await tx.employeePaymentAccount.create({
          data: {
            employeeId,
            tenantId,
            createdById: changedById,
            method: data.method,
            bankName: data.bankName?.trim() || null,
            accountType: data.accountType ?? null,
            accountNumber: data.accountNumber?.trim() || null,
            mobilePaymentPhone: data.mobilePaymentPhone?.trim() || null,
          },
          select: {
            id: true,
            employeeId: true,
            method: true,
            bankName: true,
            accountType: true,
            accountNumber: true,
            mobilePaymentPhone: true,
            effectiveFrom: true,
          },
        });
        return {
          ...record,
          accountType: record.accountType as EmployeePaymentDetails['accountType'],
          method: record.method as EmployeePaymentDetails['method'],
        };
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async clearPaymentDetails(employeeId: string, tenantId: string): Promise<boolean> {
    return this.prisma.$transaction(
      async (tx) => {
        const employee = await tx.employee.findFirst({
          where: { id: employeeId, tenantId, deletedAt: null },
          select: { id: true },
        });
        if (!employee) return false;
        await tx.employeePaymentAccount.updateMany({
          where: { employeeId, tenantId, isCurrent: true },
          data: { isCurrent: false, effectiveTo: new Date() },
        });
        return true;
      },
      { isolationLevel: 'Serializable' },
    );
  }

  async createDepartment(data: {
    tenantId: string;
    name: string;
    description?: string;
  }): Promise<Department> {
    const r = await this.prisma.department.create({
      data: { ...data, description: data.description ?? null },
    });
    return new Department(
      r.id,
      r.tenantId,
      r.name,
      r.description,
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async findAllDepartments(tenantId: string): Promise<Department[]> {
    const records = await this.prisma.department.findMany({ where: { tenantId, isActive: true } });
    return records.map(
      (r) =>
        new Department(
          r.id,
          r.tenantId,
          r.name,
          r.description,
          r.isActive,
          r.createdAt,
          r.updatedAt,
        ),
    );
  }

  async findDepartmentById(id: string): Promise<Department | null> {
    const r = await this.prisma.department.findUnique({ where: { id } });
    if (!r) return null;
    return new Department(
      r.id,
      r.tenantId,
      r.name,
      r.description,
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async updateDepartment(
    id: string,
    data: Partial<{ name: string; description: string; isActive: boolean }>,
  ): Promise<Department> {
    const r = await this.prisma.department.update({ where: { id }, data });
    return new Department(
      r.id,
      r.tenantId,
      r.name,
      r.description,
      r.isActive,
      r.createdAt,
      r.updatedAt,
    );
  }

  async deleteDepartment(id: string): Promise<void> {
    await this.prisma.department.update({ where: { id }, data: { isActive: false } });
  }

  async createSalaryEntry(data: {
    employeeId: string;
    salary: number;
    effectiveDate: string;
    reason?: string;
  }): Promise<SalaryHistory> {
    const r = await this.prisma.salaryHistory.create({
      data: {
        employeeId: data.employeeId,
        salary: data.salary,
        effectiveDate: new Date(data.effectiveDate),
        reason: data.reason ?? null,
      },
    });
    return new SalaryHistory(
      r.id,
      r.employeeId,
      Number(r.salary),
      r.effectiveDate,
      r.reason,
      r.createdAt,
    );
  }

  async findSalaryHistory(employeeId: string): Promise<SalaryHistory[]> {
    const records = await this.prisma.salaryHistory.findMany({
      where: { employeeId },
      orderBy: { effectiveDate: 'desc' },
    });
    return records.map(
      (r) =>
        new SalaryHistory(
          r.id,
          r.employeeId,
          Number(r.salary),
          r.effectiveDate,
          r.reason,
          r.createdAt,
        ),
    );
  }
}
