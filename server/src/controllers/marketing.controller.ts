import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import {
  AuthenticatedRequest,
  Public,
  Roles,
} from '../security/auth.guards.js';
import {
  claimReferralCode,
  createBundle,
  createPromo,
  deleteBundle,
  deletePromo,
  getCustomerReminders,
  getLoyaltySummary,
  listBundles,
  listPromos,
  runReminderBatch,
  scheduleRefillReminder,
  setCartPointsToRedeem,
  togglePromoStatus,
  updateBundle,
  updatePromo,
  updateRefillReminderStatus,
} from '../services/marketing.service.js';

@Controller('marketing')
export class MarketingController {
  // --- Feature 16: Targeted Promos & Bundles ---
  @Get('promos')
  getPromos(@Req() req: AuthenticatedRequest) {
    return { promos: listPromos({ id: req.auth!.id, role: req.auth!.role }) };
  }

  @Post('promos')
  @Roles('seller', 'admin')
  postPromo(@Req() req: AuthenticatedRequest, @Body() body: any) {
    return { promo: createPromo({ id: req.auth!.id, role: req.auth!.role }, body) };
  }

  @Patch('promos/:id')
  @Roles('seller', 'admin')
  patchPromo(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    return { promo: updatePromo({ id: req.auth!.id, role: req.auth!.role }, id, body) };
  }

  @Delete('promos/:id')
  @Roles('seller', 'admin')
  removePromo(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number) {
    return deletePromo({ id: req.auth!.id, role: req.auth!.role }, id);
  }

  @Patch('promos/:id/status')
  @Roles('seller', 'admin')
  patchPromoStatus(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { isActive: boolean },
  ) {
    return {
      promo: togglePromoStatus({ id: req.auth!.id, role: req.auth!.role }, id, Boolean(body?.isActive)),
    };
  }

  @Public()
  @Get('bundles')
  getActiveBundles() {
    return { bundles: listBundles(true) };
  }

  @Get('bundles/manage')
  @Roles('seller', 'admin')
  getManagedBundles(@Req() req: AuthenticatedRequest) {
    return { bundles: listBundles(false, { id: req.auth!.id, role: req.auth!.role }) };
  }

  @Post('bundles')
  @Roles('seller', 'admin')
  postBundle(@Req() req: AuthenticatedRequest, @Body() body: any) {
    return { bundle: createBundle({ id: req.auth!.id, role: req.auth!.role }, body) };
  }

  @Patch('bundles/:id')
  @Roles('seller', 'admin')
  patchBundle(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: any,
  ) {
    return { bundle: updateBundle({ id: req.auth!.id, role: req.auth!.role }, id, body) };
  }

  @Delete('bundles/:id')
  @Roles('seller', 'admin')
  removeBundle(@Req() req: AuthenticatedRequest, @Param('id', ParseIntPipe) id: number) {
    return deleteBundle({ id: req.auth!.id, role: req.auth!.role }, id);
  }

  // --- Feature 17: Abandoned-Cart & Refill Reminders ---
  @Get('reminders')
  getReminders(@Req() req: AuthenticatedRequest) {
    return getCustomerReminders(req.auth!.id);
  }

  @Post('reminders/refills')
  postRefillReminder(
    @Req() req: AuthenticatedRequest,
    @Body() body: { orderId: number; productId: number; intervalDays?: number },
  ) {
    return {
      reminder: scheduleRefillReminder(
        req.auth!.id,
        Number(body.orderId),
        Number(body.productId),
        body.intervalDays,
      ),
    };
  }

  @Patch('reminders/refills/:id')
  patchRefillReminder(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseIntPipe) id: number,
    @Body() body: { action: 'snooze' | 'dismiss' | 'complete'; snoozeDays?: number },
  ) {
    return {
      reminder: updateRefillReminderStatus(req.auth!.id, id, body.action, body.snoozeDays),
    };
  }

  @Post('reminders/dispatch')
  @Roles('admin')
  dispatchReminders(@Query('hours') hours?: string) {
    return runReminderBatch(hours != null ? Number(hours) : 2);
  }

  // --- Feature 18: Loyalty Points & Referral Program ---
  @Get('loyalty')
  getLoyalty(@Req() req: AuthenticatedRequest) {
    return getLoyaltySummary(req.auth!.id);
  }

  @Post('loyalty/referral/claim')
  postClaimReferral(@Req() req: AuthenticatedRequest, @Body() body: { code: string }) {
    return claimReferralCode(req.auth!.id, body.code);
  }

  @Post('loyalty/redeem')
  postRedeemPoints(@Req() req: AuthenticatedRequest, @Body() body: { points: number }) {
    return setCartPointsToRedeem(req.auth!.id, body.points);
  }
}