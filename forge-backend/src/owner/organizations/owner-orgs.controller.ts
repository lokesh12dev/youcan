import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  AuthenticatedUser,
  CurrentUser,
  OwnerConsoleOnly,
  Phase2Only,
} from '../../auth/decorators';
import {
  BranchScopeFrom,
  OrgScopeFrom,
  OwnerContext,
  OwnerResolvedContext,
  RequireOwnerPermissions,
} from '../rbac/owner-rbac.decorator';
import { OwnerRbacGuard } from '../rbac/owner-rbac.guard';
import { ALL_ORG_ROLES, ROLE_PERMISSION_MATRIX } from '../rbac/permissions';
import {
  AssignRoleMembershipDto,
  CreateBranchDto,
  CreateLegalEntityDto,
  CreateOrganizationDto,
  UpdateBranchDto,
  UpdateOrganizationDto,
} from './owner-orgs.dto';
import { OwnerOrgsService } from './owner-orgs.service';

@Phase2Only()
@OwnerConsoleOnly()
@Controller('owner')
export class OwnerOrgsController {
  constructor(private readonly orgsService: OwnerOrgsService) {}

  @Get('rbac/matrix')
  getRbacMatrix() {
    return {
      roles: ALL_ORG_ROLES.map((role) => ({
        role,
        permissions: ROLE_PERMISSION_MATRIX[role],
      })),
    };
  }

  @Post('organizations')
  createOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: CreateOrganizationDto,
  ) {
    return this.orgsService.createOrganization(user.userId, user.role, dto);
  }

  @UseGuards(OwnerRbacGuard)
  @Get('organizations/:orgId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ORG_READ')
  getOrganization(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.orgsService.getOrganizationDetails(
      ctx.organizationId,
      ctx.hasAllBranchAccess ? null : ctx.allowedBranchIds,
    );
  }

  @UseGuards(OwnerRbacGuard)
  @Patch('organizations/:orgId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ORG_UPDATE')
  updateOrganization(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: UpdateOrganizationDto,
  ) {
    return this.orgsService.updateOrganization(ctx.organizationId, user.userId, dto);
  }

  @UseGuards(OwnerRbacGuard)
  @Get('organizations/:orgId/legal-entities')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ORG_READ')
  listLegalEntities(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.orgsService.listLegalEntities(ctx.organizationId);
  }

  @UseGuards(OwnerRbacGuard)
  @Post('organizations/:orgId/legal-entities')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ORG_UPDATE')
  createLegalEntity(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateLegalEntityDto,
  ) {
    return this.orgsService.createLegalEntity(ctx.organizationId, user.userId, dto);
  }

  @UseGuards(OwnerRbacGuard)
  @Get('organizations/:orgId/branches')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('BRANCH_READ')
  listBranches(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.orgsService.listBranches(
      ctx.organizationId,
      ctx.hasAllBranchAccess ? null : ctx.allowedBranchIds,
    );
  }

  @UseGuards(OwnerRbacGuard)
  @Post('organizations/:orgId/branches')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('BRANCH_CREATE')
  createBranch(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: CreateBranchDto,
  ) {
    return this.orgsService.createBranch(ctx.organizationId, user.userId, dto);
  }

  @UseGuards(OwnerRbacGuard)
  @Patch('organizations/:orgId/branches/:branchId')
  @OrgScopeFrom('params', 'orgId')
  @BranchScopeFrom('params', 'branchId', false)
  @RequireOwnerPermissions('BRANCH_UPDATE')
  updateBranch(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('branchId') branchId: string,
    @Body() dto: UpdateBranchDto,
  ) {
    return this.orgsService.updateBranch(
      ctx.organizationId,
      branchId,
      user.userId,
      dto,
    );
  }

  @UseGuards(OwnerRbacGuard)
  @Get('organizations/:orgId/memberships')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ORG_READ')
  listMemberships(@OwnerContext() ctx: OwnerResolvedContext) {
    return this.orgsService.listMemberships(ctx.organizationId);
  }

  @UseGuards(OwnerRbacGuard)
  @Post('organizations/:orgId/memberships')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ROLE_ASSIGN')
  assignMembership(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Body() dto: AssignRoleMembershipDto,
  ) {
    return this.orgsService.assignMembership(ctx.organizationId, user.userId, dto);
  }

  @UseGuards(OwnerRbacGuard)
  @Delete('organizations/:orgId/memberships/:membershipId')
  @OrgScopeFrom('params', 'orgId')
  @RequireOwnerPermissions('ROLE_REVOKE')
  revokeMembership(
    @CurrentUser() user: AuthenticatedUser,
    @OwnerContext() ctx: OwnerResolvedContext,
    @Param('membershipId') membershipId: string,
  ) {
    return this.orgsService.revokeMembership(
      ctx.organizationId,
      membershipId,
      user.userId,
    );
  }
}
