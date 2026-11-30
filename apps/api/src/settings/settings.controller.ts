import { Body, Controller, Get, Patch, UseGuards } from '@nestjs/common';
import { TaxMode } from '@prisma/client';
import { IsBoolean, IsEnum, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { AuthenticatedUser, CurrentUser } from '../auth/current-user.decorator';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RequirePermissions } from '../auth/permissions.decorator';
import { PermissionsGuard } from '../auth/permissions.guard';
import { SettingsService } from './settings.service';

class UpdateSettingsDto {
  @IsOptional() @IsString() cafeName?: string;
  @IsOptional() @IsString() tagline?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() gstin?: string | null;
  @IsOptional() @IsBoolean() gstEnabled?: boolean;
  @IsOptional() @IsNumber() @Min(0) @Max(28) gstRate?: number;
  @IsOptional() @IsEnum(TaxMode) taxMode?: TaxMode;
  @IsOptional() @IsString() receiptFooter?: string;
  @IsOptional() @IsString() invoicePrefix?: string;
}

@Controller('settings')
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Get('public')
  async getPublicBranding() {
    const s = await this.settingsService.getSettings();
    return {
      cafeName: s.cafeName,
      tagline: s.tagline,
      address: s.address,
      phone: s.phone,
      email: s.email,
      gstin: s.gstin,
      currencyCode: s.currencyCode,
      currencySymbol: s.currencySymbol,
      gstEnabled: s.gstEnabled,
      gstRate: s.gstRate,
      taxMode: s.taxMode,
      receiptFooter: s.receiptFooter,
    };
  }

  @Get()
  @UseGuards(JwtAuthGuard)
  async getSettings() {
    return this.settingsService.getSettings();
  }

  @Patch()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('settings.manage')
  async updateSettings(@Body() dto: UpdateSettingsDto, @CurrentUser() user: AuthenticatedUser) {
    return this.settingsService.updateSettings(dto, user.id);
  }
}
