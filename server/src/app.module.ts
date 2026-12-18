
import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './controllers/auth.controller.js';
import { CatalogueController } from './controllers/catalogue.controller.js';
import { CartController } from './controllers/cart.controller.js';
import { AddressesController } from './controllers/addresses.controller.js';
import { CheckoutController } from './controllers/checkout.controller.js';
import { OrdersController } from './controllers/orders.controller.js';
import { PaymentsController } from './controllers/payments.controller.js';
import { SellerController } from './controllers/seller.controller.js';
import { PrescriptionsController } from './controllers/prescriptions.controller.js';
import { AnalyticsController } from './controllers/analytics.controller.js';
import { AdminController } from './controllers/admin.controller.js';
import { DoctorsController } from './controllers/doctors.controller.js';
import { AppointmentsController } from './controllers/appointments.controller.js';
import { DigitalPrescriptionsController } from './controllers/digitalPrescriptions.controller.js';
import { RemindersController } from './controllers/reminders.controller.js';
import { CampaignsController } from './controllers/campaigns.controller.js';
import { ReviewsController, ComplaintsController, DoctorProfilesController } from './controllers/reviews.controller.js';
import { PharmaciesController } from './controllers/pharmacies.controller.js';
import { BroadcastsController } from './controllers/broadcasts.controller.js';
import { DonationsController } from './controllers/donations.controller.js';
import { AuthGuard, RolesGuard } from './security/auth.guards.js';
import { MarketingController } from './controllers/marketing.controller.js';

@Module({
  controllers: [
    AuthController,
    CatalogueController,
    CartController,
    AddressesController,
    CheckoutController,
    OrdersController,
    PaymentsController,
    SellerController,
    PrescriptionsController,
    AnalyticsController,
    AdminController,
    MarketingController,
    DoctorsController,
    AppointmentsController,
    DigitalPrescriptionsController,
    RemindersController,
    CampaignsController,
    ReviewsController,
    ComplaintsController,
    DoctorProfilesController,
    PharmaciesController,
    BroadcastsController,
    DonationsController,
  ],
  providers: [
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}