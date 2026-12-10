import crypto from 'crypto';
import prisma from '../config/prisma';
import { emitToRegisteredUser, broadcastToRegisteredUsers } from '../config/socket';
import { AuditService } from '../utils/audit';
import { PublicUserService, VALID_BLOOD_GROUPS } from './publicUser.service';

export type BloodRequestStatus = 'ACTIVE' | 'FULFILLED' | 'CANCELLED';

export interface CreateBloodRequestDTO {
  requesterId: string;
  patientName: string;
  bloodGroup: string;
  hospitalLocation: string;
  contactPhone: string;
  unitsRequired: number;
  description?: string | null;
  urgency?: string;
}

export class BloodRequestService {
  private static normalizeLocationTokens(loc?: string | null): string[] {
    if (!loc) return [];
    return loc
      .toLowerCase()
      .split(/[\s,.-]+/)
      .map((t) => t.trim())
      .filter((t) => t.length >= 3);
  }

  private static isLocationMatch(userLocation?: string | null, requestLocation?: string | null): boolean {
    if (!userLocation || !requestLocation) return false;
    const u = userLocation.trim().toLowerCase();
    const r = requestLocation.trim().toLowerCase();
    if (!u || !r) return false;
    if (r.includes(u) || u.includes(r)) return true;

    const uTokens = this.normalizeLocationTokens(u);
    const rTokens = this.normalizeLocationTokens(r);
    return uTokens.some((tok) => rTokens.includes(tok));
  }

  private static buildNotificationPayload(reqRecord: {
    id: string;
    requestCode: string;
    requesterId: string;
    requesterName: string;
    patientName: string;
    bloodGroup: string;
    hospitalLocation: string;
    contactPhone: string;
    unitsRequired: number;
    description?: string | null;
    urgency: string;
    status: string;
    createdAt: Date;
  }) {
    return {
      bloodRequestId: reqRecord.id,
      requestCode: reqRecord.requestCode,
      requesterId: reqRecord.requesterId,
      requesterName: reqRecord.requesterName,
      patientName: reqRecord.patientName,
      bloodGroup: reqRecord.bloodGroup,
      hospitalLocation: reqRecord.hospitalLocation,
      contactPhone: reqRecord.contactPhone,
      unitsRequired: reqRecord.unitsRequired,
      description: reqRecord.description || null,
      urgency: reqRecord.urgency || 'URGENT',
      status: reqRecord.status,
      createdAt: reqRecord.createdAt.toISOString(),
    };
  }

  /**
   * Create an Emergency Blood Request with duplicate & spam protection,
   * then broadcast prioritized real-time notifications via Socket.IO + DB persistence.
   */
  static async createBloodRequest(dto: CreateBloodRequestDTO) {
    const requester = await prisma.registeredUser.findUnique({
      where: { id: dto.requesterId },
    });
    if (!requester) {
      throw new Error('Only registered users can raise an emergency blood request. Please complete your profile setup first.');
    }

    const patientName = (dto.patientName || '').trim();
    const bloodGroup = PublicUserService.normalizeBloodGroup(dto.bloodGroup);
    const hospitalLocation = (dto.hospitalLocation || '').trim();
    const contactPhone = PublicUserService.normalizeMobile(dto.contactPhone);
    const unitsRequired = Number(dto.unitsRequired);
    const description = dto.description?.trim() || null;
    const urgency = (dto.urgency || 'URGENT').toUpperCase().trim() || 'URGENT';

    if (patientName.length < 2) {
      throw new Error('Patient name is required (minimum 2 characters).');
    }
    if (!bloodGroup || !(VALID_BLOOD_GROUPS as readonly string[]).includes(bloodGroup)) {
      throw new Error('Please select a valid required blood group (e.g., O+, A+, B-, AB+).');
    }
    if (hospitalLocation.length < 3) {
      throw new Error('Hospital / location is required.');
    }
    if (!/^[6-9]\d{9}$/.test(contactPhone)) {
      throw new Error('Please enter a valid 10-digit contact phone number.');
    }
    if (!Number.isInteger(unitsRequired) || unitsRequired < 1 || unitsRequired > 20) {
      throw new Error('Units required must be a whole number between 1 and 20.');
    }

    // ------------------------------------------------------------------
    // DUPLICATE & SPAM PROTECTION
    // ------------------------------------------------------------------
    const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
    const duplicateActive = await prisma.bloodRequest.findFirst({
      where: {
        status: 'ACTIVE',
        bloodGroup,
        createdAt: { gte: sixHoursAgo },
        AND: [
          {
            OR: [{ contactPhone }, { requesterId: requester.id }],
          },
          {
            hospitalLocation: { equals: hospitalLocation, mode: 'insensitive' },
          },
        ],
      },
    });

    if (duplicateActive) {
      throw new Error(
        `Duplicate alert prevented: An active ${bloodGroup} blood request at "${hospitalLocation}" for this contact is already live (#${duplicateActive.requestCode}).`
      );
    }

    // Spam / rate-limit protection: 60-second cooldown + max 3 requests per hour
    const sixtySecondsAgo = new Date(Date.now() - 60 * 1000);
    const veryRecent = await prisma.bloodRequest.findFirst({
      where: {
        OR: [{ requesterId: requester.id }, { contactPhone }],
        createdAt: { gte: sixtySecondsAgo },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (veryRecent) {
      throw new Error(
        'Please wait at least 1 minute before submitting another emergency blood request.'
      );
    }

    const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000);
    const recentHourCount = await prisma.bloodRequest.count({
      where: {
        OR: [{ requesterId: requester.id }, { contactPhone }],
        createdAt: { gte: oneHourAgo },
      },
    });

    if (recentHourCount >= 3) {
      throw new Error(
        'Spam limit reached: Maximum 3 emergency blood requests can be submitted per hour. Please update or manage your existing active requests.'
      );
    }

    // Generate readable request code
    const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const hexPart = crypto.randomBytes(2).toString('hex').toUpperCase();
    const requestCode = `BLD-${datePart}-${hexPart}`;

    const bloodRequest = await prisma.bloodRequest.create({
      data: {
        requestCode,
        requesterId: requester.id,
        requesterName: requester.fullName,
        patientName,
        bloodGroup,
        hospitalLocation,
        contactPhone,
        unitsRequired,
        description,
        urgency,
        status: 'ACTIVE',
      },
    });

    // ------------------------------------------------------------------
    // PRIORITIZED REAL-TIME NOTIFICATION DISPATCH + FALLBACK TO ALL USERS
    // ------------------------------------------------------------------
    const allRegisteredUsers = await prisma.registeredUser.findMany({
      select: { id: true, fullName: true, bloodGroup: true, location: true },
    });

    const payloadObj = this.buildNotificationPayload(bloodRequest);
    const payloadJson = JSON.stringify(payloadObj);
    const title = 'Emergency Blood Required';
    const message = `${urgency} • ${bloodGroup} Blood Group • Patient: ${patientName} • Location: ${hospitalLocation} • Units Required: ${unitsRequired} • Contact: ${contactPhone}`;

    let priorityBothCount = 0;
    let priorityBloodCount = 0;
    let priorityLocationCount = 0;
    let fallbackCount = 0;

    type RecipientTask = {
      userId: string;
      tierOrder: number;
      priorityTier: string;
      matchReason: string | null;
    };

    const prioritizedRecipients: RecipientTask[] = allRegisteredUsers.map((u) => {
      const bloodMatch =
        Boolean(u.bloodGroup) && u.bloodGroup!.trim().toUpperCase() === bloodGroup;
      const locMatch = this.isLocationMatch(u.location, hospitalLocation);

      if (bloodMatch && locMatch) {
        priorityBothCount++;
        return {
          userId: u.id,
          tierOrder: 1,
          priorityTier: 'PRIORITY_1_BOTH',
          matchReason: `Matches ${bloodGroup} & ${u.location}`,
        };
      }
      if (bloodMatch) {
        priorityBloodCount++;
        return {
          userId: u.id,
          tierOrder: 2,
          priorityTier: 'PRIORITY_2_BLOOD',
          matchReason: `Matches ${bloodGroup} Blood Group`,
        };
      }
      if (locMatch) {
        priorityLocationCount++;
        return {
          userId: u.id,
          tierOrder: 3,
          priorityTier: 'PRIORITY_3_LOCATION',
          matchReason: `Near ${u.location}`,
        };
      }
      fallbackCount++;
      return {
        userId: u.id,
        tierOrder: 4,
        priorityTier: 'FALLBACK_ALL',
        matchReason: null,
      };
    });

    // Sort so priority blood/location matches are processed and emitted first
    prioritizedRecipients.sort((a, b) => a.tierOrder - b.tierOrder);

    const createdNotifications = await prisma.$transaction(
      async (tx) => {
        const rows = [];
        for (const rec of prioritizedRecipients) {
          const notif = await tx.userNotification.create({
            data: {
              userId: rec.userId,
              bloodRequestId: bloodRequest.id,
              type: 'EMERGENCY_BLOOD_REQUEST',
              priorityTier: rec.priorityTier,
              matchReason: rec.matchReason,
              title,
              message,
              payloadJson,
              isRead: false,
            },
          });
          rows.push(notif);
        }
        return rows;
      },
      { maxWait: 15000, timeout: 30000 }
    );

    // Emit prioritized Socket.IO notifications first, then fallback broadcast
    for (const notif of createdNotifications) {
      emitToRegisteredUser(notif.userId, 'blood_request:notification', {
        notification: {
          ...notif,
          payload: payloadObj,
        },
        bloodRequest,
      });
    }

    // Broadcast list refresh to all connected clients
    broadcastToRegisteredUsers('blood_request:list_changed', {
      action: 'CREATED',
      bloodRequest,
    });

    await AuditService.log({
      action: 'CREATE_BLOOD_REQUEST',
      entity: 'BloodRequest',
      entityId: bloodRequest.id,
      details: {
        requestCode,
        bloodGroup,
        hospitalLocation,
        unitsRequired,
        totalUsersNotified: createdNotifications.length,
        priorityBothCount,
        priorityBloodCount,
        priorityLocationCount,
        fallbackCount,
      },
    });

    return {
      bloodRequest,
      broadcastStats: {
        totalUsersNotified: createdNotifications.length,
        priorityBothCount,
        priorityBloodCount,
        priorityLocationCount,
        fallbackCount,
      },
    };
  }

  /**
   * List emergency blood requests with optional filters
   */
  static async listBloodRequests(filters?: {
    status?: string;
    bloodGroup?: string;
    search?: string;
    requesterId?: string;
  }) {
    const where: any = {};

    if (filters?.status && filters.status !== 'ALL') {
      where.status = filters.status.toUpperCase().trim();
    }
    if (filters?.bloodGroup && filters.bloodGroup !== 'ALL') {
      where.bloodGroup = filters.bloodGroup.toUpperCase().trim();
    }
    if (filters?.requesterId) {
      where.requesterId = filters.requesterId;
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim();
      where.OR = [
        { requestCode: { contains: q, mode: 'insensitive' } },
        { patientName: { contains: q, mode: 'insensitive' } },
        { hospitalLocation: { contains: q, mode: 'insensitive' } },
        { bloodGroup: { contains: q, mode: 'insensitive' } },
        { contactPhone: { contains: q } },
      ];
    }

    return prisma.bloodRequest.findMany({
      where,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  static async getBloodRequestById(id: string) {
    const reqRecord = await prisma.bloodRequest.findFirst({
      where: {
        OR: [{ id }, { requestCode: { equals: id, mode: 'insensitive' } }],
      },
    });
    if (!reqRecord) throw new Error('Emergency blood request not found.');
    return reqRecord;
  }

  /**
   * Update blood request status (ACTIVE -> FULFILLED / CANCELLED)
   * Automatically notifies all registered users when FULFILLED (or CANCELLED).
   */
  static async updateBloodRequestStatus(
    requestId: string,
    status: BloodRequestStatus,
    actor: { requesterId?: string; isAdmin?: boolean }
  ) {
    const existing = await prisma.bloodRequest.findUnique({
      where: { id: requestId },
    });
    if (!existing) {
      throw new Error('Emergency blood request not found.');
    }

    if (!actor.isAdmin && existing.requesterId !== actor.requesterId) {
      throw new Error('Only the requester who raised this request or an administrator can update its status.');
    }

    if (existing.status === status) {
      return existing;
    }

    const now = new Date();
    const updated = await prisma.bloodRequest.update({
      where: { id: requestId },
      data: {
        status,
        fulfilledAt: status === 'FULFILLED' ? now : existing.fulfilledAt,
        cancelledAt: status === 'CANCELLED' ? now : existing.cancelledAt,
      },
    });

    if (status === 'FULFILLED' || status === 'CANCELLED') {
      const allUsers = await prisma.registeredUser.findMany({
        select: { id: true },
      });

      const payloadObj = this.buildNotificationPayload(updated);
      const payloadJson = JSON.stringify(payloadObj);
      const isFulfilled = status === 'FULFILLED';
      const notifType = isFulfilled ? 'BLOOD_REQUEST_FULFILLED' : 'BLOOD_REQUEST_CANCELLED';
      const title = isFulfilled ? 'Blood Request Fulfilled' : 'Blood Request Cancelled';
      const message = isFulfilled
        ? `Good news! The emergency ${updated.bloodGroup} blood request for ${updated.patientName} at ${updated.hospitalLocation} has been fulfilled. Thank you to everyone who responded!`
        : `Update: The emergency ${updated.bloodGroup} blood request for ${updated.patientName} at ${updated.hospitalLocation} has been cancelled.`;

      const notifications = await prisma.$transaction(
        async (tx) => {
          const createdRows = [];
          for (const u of allUsers) {
            const n = await tx.userNotification.create({
              data: {
                userId: u.id,
                bloodRequestId: updated.id,
                type: notifType,
                priorityTier: 'FALLBACK_ALL',
                title,
                message,
                payloadJson,
                isRead: false,
              },
            });
            createdRows.push(n);
          }
          return createdRows;
        },
        { maxWait: 15000, timeout: 30000 }
      );

      for (const notif of notifications) {
        emitToRegisteredUser(notif.userId, 'blood_request:notification', {
          notification: {
            ...notif,
            payload: payloadObj,
          },
          bloodRequest: updated,
        });
      }
    }

    broadcastToRegisteredUsers('blood_request:list_changed', {
      action: 'UPDATED',
      bloodRequest: updated,
    });

    await AuditService.log({
      action: `BLOOD_REQUEST_${status}`,
      entity: 'BloodRequest',
      entityId: updated.id,
      details: { requestCode: updated.requestCode, status },
    });

    return updated;
  }

  /**
   * Fetch notification history for a registered user
   */
  static async getUserNotifications(userId: string, unreadOnly = false) {
    const where: any = { userId };
    if (unreadOnly) {
      where.isRead = false;
    }

    const [notifications, unreadCount] = await Promise.all([
      prisma.userNotification.findMany({
        where,
        include: {
          bloodRequest: true,
        },
        orderBy: [{ createdAt: 'desc' }],
        take: 100,
      }),
      prisma.userNotification.count({
        where: { userId, isRead: false },
      }),
    ]);

    const parsed = notifications.map((n) => {
      let payload = null;
      try {
        payload = n.payloadJson ? JSON.parse(n.payloadJson) : null;
      } catch {
        payload = null;
      }
      return {
        ...n,
        payload,
      };
    });

    return { notifications: parsed, unreadCount };
  }

  static async markNotificationRead(notificationId: string, userId: string) {
    const existing = await prisma.userNotification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new Error('Notification not found.');
    }

    if (existing.isRead) return existing;

    return prisma.userNotification.update({
      where: { id: notificationId },
      data: { isRead: true, readAt: new Date() },
    });
  }

  static async markAllNotificationsRead(userId: string) {
    const res = await prisma.userNotification.updateMany({
      where: { userId, isRead: false },
      data: { isRead: true, readAt: new Date() },
    });
    return { markedCount: res.count };
  }
}
