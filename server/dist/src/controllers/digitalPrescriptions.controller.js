var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
import { Body, Controller, Get, HttpCode, Param, Post, Req } from '@nestjs/common';
import { z } from 'zod';
import { Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseAppointmentId, parseDigitalRxId, parseProductId } from '../utils/ids.js';
import { addDigitalPrescriptionToCart, getDigitalPrescriptionView, issueDigitalPrescription, listDigitalPrescriptions, } from '../services/digitalPrescriptions.js';
const issueSchema = z.object({
    diagnosis: z.string().trim().min(2).max(500),
    advice: z.string().trim().max(2000).optional(),
    validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
    items: z
        .array(z.object({
        productId: z.string().regex(/^p\d+$/i).optional().nullable(),
        medicineName: z.string().trim().min(2).max(200),
        dosage: z.string().trim().min(1).max(100),
        frequency: z.string().trim().min(1).max(60),
        durationDays: z.coerce.number().int().min(1).max(365),
        instructions: z.string().trim().max(300).optional(),
        quantity: z.coerce.number().int().min(1).max(200).default(1),
        scheduleTimes: z.array(z.string().regex(/^\d{2}:\d{2}$/)).optional(),
    }))
        .min(1)
        .max(20),
});
let DigitalPrescriptionsController = class DigitalPrescriptionsController {
    issue(req, id, body) {
        const input = parseInput(issueSchema, body);
        return {
            prescription: issueDigitalPrescription(parseAppointmentId(id), req.auth, {
                diagnosis: input.diagnosis,
                advice: input.advice,
                validUntil: input.validUntil,
                items: input.items.map((item) => ({
                    ...item,
                    productId: item.productId ? parseProductId(item.productId) : null,
                })),
            }),
        };
    }
    list(req) {
        return { prescriptions: listDigitalPrescriptions(req.auth) };
    }
    detail(req, id) {
        return { prescription: getDigitalPrescriptionView(parseDigitalRxId(id), req.auth) };
    }
    orderMedicines(req, id) {
        return addDigitalPrescriptionToCart(parseDigitalRxId(id), req.auth.id);
    }
};
__decorate([
    Post('appointments/:id/prescription'),
    Roles('doctor', 'admin'),
    __param(0, Req()),
    __param(1, Param('id')),
    __param(2, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String, Object]),
    __metadata("design:returntype", void 0)
], DigitalPrescriptionsController.prototype, "issue", null);
__decorate([
    Get('digital-prescriptions'),
    Roles('customer', 'doctor', 'admin'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DigitalPrescriptionsController.prototype, "list", null);
__decorate([
    Get('digital-prescriptions/:id'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], DigitalPrescriptionsController.prototype, "detail", null);
__decorate([
    Post('digital-prescriptions/:id/order'),
    HttpCode(200),
    Roles('customer'),
    __param(0, Req()),
    __param(1, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], DigitalPrescriptionsController.prototype, "orderMedicines", null);
DigitalPrescriptionsController = __decorate([
    Roles('customer', 'doctor', 'seller', 'admin'),
    Controller()
], DigitalPrescriptionsController);
export { DigitalPrescriptionsController };
