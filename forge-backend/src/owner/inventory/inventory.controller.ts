import {
  Body, ConflictException, Controller, ForbiddenException, Get, Param, Post,
  Query, UseGuards,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';
import {
  AuthenticatedUser, CurrentUser, OwnerConsoleOnly, Phase2Only,
} from '../../auth/decorators';
import { PrismaService } from '../../prisma/prisma.service';
import { OwnerAuditService } from '../audit/owner-audit.service';
import {
  BranchScopeFrom, OrgScopeFrom, OwnerContext, OwnerResolvedContext, RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';

const codePattern = /^[A-Z0-9][A-Z0-9._-]{0,39}$/;

function normalizeCode({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim().toUpperCase() : value;
}

function trimText({ value }: { value: unknown }) {
  return typeof value === 'string' ? value.trim() : value;
}

class InventoryListQuery {
  @IsOptional()
  @IsString()
  @Matches(codePattern)
  after?: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 50;
}

class InventoryNameDto {
  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  name: string;
}

class CreateProductDto extends InventoryNameDto {
  @Transform(normalizeCode)
  @IsString()
  @Matches(codePattern)
  sku: string;

  @Transform(trimText)
  @IsString()
  @MinLength(1)
  @MaxLength(20)
  unit: string;
}

class CreateWarehouseDto extends InventoryNameDto {
  @Transform(normalizeCode)
  @IsString()
  @Matches(codePattern)
  code: string;
}

function page<T>(rows: T[], limit: number, key: (row: T) => string) {
  const items = rows.slice(0, limit);
  return { items, nextCursor: rows.length > limit ? key(items[limit - 1]) : null };
}

@Phase2Only()
@OwnerConsoleOnly()
@UseGuards(OwnerRbacGuard)
@OrgScopeFrom('params', 'orgId')
@Controller('owner/organizations/:orgId')
export class InventoryController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: OwnerAuditService,
  ) {}

  @Get('inventory/products')
  @RequireOwnerPermissions('INVENTORY_READ')
  async products(@OwnerContext() scope: OwnerResolvedContext, @Query() query: InventoryListQuery) {
    const rows = await this.prisma.inventoryProduct.findMany({
      where: {
        organizationId: scope.organizationId,
        sku: query.after ? { gt: query.after } : undefined,
      },
      orderBy: { sku: 'asc' },
      take: query.limit + 1,
    });
    return page(rows, query.limit, (product) => product.sku);
  }

  @Post('inventory/products')
  @RequireOwnerPermissions('INVENTORY_WRITE')
  async createProduct(
    @OwnerContext() scope: OwnerResolvedContext,
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateProductDto,
  ) {
    if (!scope.hasAllBranchAccess) {
      throw new ForbiddenException('Creating shared products requires access to all branches.');
    }
    try {
      return await this.prisma.$transaction(async (tx) => {
        const product = await tx.inventoryProduct.create({
          data: {
            organizationId: scope.organizationId, sku: dto.sku, name: dto.name, unit: dto.unit,
          },
        });
        await this.audit.record({
          organizationId: scope.organizationId, actorUserId: user.userId,
          action: 'INVENTORY_PRODUCT_CREATED', resourceType: 'INVENTORY_PRODUCT',
          resourceId: product.id,
        }, tx);
        return product;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This SKU already exists.');
      }
      throw error;
    }
  }

  @Get('branches/:branchId/inventory/warehouses')
  @BranchScopeFrom('params', 'branchId', false)
  @RequireOwnerPermissions('INVENTORY_READ')
  async warehouses(
    @OwnerContext() scope: OwnerResolvedContext,
    @Param('branchId') branchId: string,
    @Query() query: InventoryListQuery,
  ) {
    const rows = await this.prisma.inventoryWarehouse.findMany({
      where: {
        organizationId: scope.organizationId,
        branchId,
        code: query.after ? { gt: query.after } : undefined,
      },
      orderBy: { code: 'asc' },
      take: query.limit + 1,
    });
    return page(rows, query.limit, (warehouse) => warehouse.code);
  }

  @Post('branches/:branchId/inventory/warehouses')
  @BranchScopeFrom('params', 'branchId', false)
  @RequireOwnerPermissions('INVENTORY_WRITE')
  async createWarehouse(
    @OwnerContext() scope: OwnerResolvedContext,
    @CurrentUser() user: AuthenticatedUser,
    @Param('branchId') branchId: string,
    @Body() dto: CreateWarehouseDto,
  ) {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const warehouse = await tx.inventoryWarehouse.create({
          data: { organizationId: scope.organizationId, branchId, code: dto.code, name: dto.name },
        });
        await this.audit.record({
          organizationId: scope.organizationId, branchId, actorUserId: user.userId,
          action: 'INVENTORY_WAREHOUSE_CREATED', resourceType: 'INVENTORY_WAREHOUSE',
          resourceId: warehouse.id,
        }, tx);
        return warehouse;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('This warehouse code already exists in the branch.');
      }
      throw error;
    }
  }
}
