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
import { Body, Controller, Delete, Get, Param, Patch, Post, Query, Req } from '@nestjs/common';
import { z } from 'zod';
import { Public, Roles } from '../security/auth.guards.js';
import { parseInput } from '../common/validation.js';
import { parseDoctorId } from '../utils/ids.js';
import { AppError } from '../middleware/errors.js';
import { addDoctorAvailability, getDoctorByUserId, getPublicDoctorDetail, listDoctorSpecialties, listPublicDoctors, removeDoctorAvailability, updateDoctorProfile, } from '../services/doctors.js';
const searchSchema = z.object({
    q: z.string().trim().max(120).optional(),
    specialty: z.string().trim().max(120).optional(),
    period: z.enum(['morning', 'afternoon', 'after_hours']).optional(),
    weekday: z.coerce.number().int().min(0).max(6).optional(),
    afterHours: z.enum(['true', 'false']).optional(),
});
const updateProfileSchema = z.object({
    specialty: z.string().trim().min(2).max(120).optional(),
    degree: z.string().trim().min(2).max(200).optional(),
    phone: z.string().trim().max(20).optional(),
    bio: z.string().trim().max(1000).optional(),
    consultationFee: z.coerce.number().min(0).max(50000).optional(),
    bmdcRegNo: z.string().trim().min(4).max(40).optional(),
});
const availabilitySchema = z.object({
    weekday: z.coerce.number().int().min(0).max(6),
    period: z.enum(['morning', 'afternoon', 'after_hours']),
    startTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
    endTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:MM format'),
});
function parseSlotId(raw) {
    const match = /^slot-(\d+)$/i.exec(raw) || /^(\d+)$/.exec(raw);
    if (!match)
        throw new AppError(400, 'Invalid availability slot ID.');
    return Number(match[1]);
}
let DoctorsController = class DoctorsController {
    list(query) {
        const input = parseInput(searchSchema, query);
        return {
            doctors: listPublicDoctors({
                q: input.q,
                specialty: input.specialty,
                period: input.period,
                weekday: input.weekday,
                afterHours: input.afterHours === 'true',
            }),
            specialties: listDoctorSpecialties(),
        };
    }
    me(req) {
        return { doctor: getDoctorByUserId(req.auth.id) };
    }
    updateMe(req, body) {
        const input = parseInput(updateProfileSchema, body);
        return { doctor: updateDoctorProfile(req.auth.id, input) };
    }
    addSlot(req, body) {
        const input = parseInput(availabilitySchema, body);
        return { doctor: addDoctorAvailability(req.auth.id, input) };
    }
    deleteSlot(req, slotId) {
        return { doctor: removeDoctorAvailability(req.auth.id, parseSlotId(slotId)) };
    }
    detail(id) {
        return getPublicDoctorDetail(parseDoctorId(id));
    }
};
__decorate([
    Public(),
    Get(),
    __param(0, Query()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "list", null);
__decorate([
    Roles('doctor'),
    Get('me'),
    __param(0, Req()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "me", null);
__decorate([
    Roles('doctor'),
    Patch('me'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "updateMe", null);
__decorate([
    Roles('doctor'),
    Post('me/availability'),
    __param(0, Req()),
    __param(1, Body()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, Object]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "addSlot", null);
__decorate([
    Roles('doctor'),
    Delete('me/availability/:slotId'),
    __param(0, Req()),
    __param(1, Param('slotId')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "deleteSlot", null);
__decorate([
    Public(),
    Get(':id'),
    __param(0, Param('id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", void 0)
], DoctorsController.prototype, "detail", null);
DoctorsController = __decorate([
    Controller('doctors')
], DoctorsController);
export { DoctorsController };
