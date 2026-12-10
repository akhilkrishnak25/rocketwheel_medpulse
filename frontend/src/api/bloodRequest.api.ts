import { api } from './client';
import { BloodRequest, BloodRequestStatus, UserNotification } from '../types';

export const bloodRequestApi = {
  create: (data: {
    requesterId: string;
    patientName: string;
    bloodGroup: string;
    hospitalLocation: string;
    contactPhone: string;
    unitsRequired: number;
    description?: string | null;
    urgency?: 'URGENT' | 'CRITICAL' | 'HIGH';
  }) =>
    api.post<{
      bloodRequest: BloodRequest;
      broadcastStats: {
        totalUsersNotified: number;
        priorityBothCount: number;
        priorityBloodCount: number;
        priorityLocationCount: number;
        fallbackCount: number;
      };
    }>('/blood-requests', data),

  list: (params?: {
    status?: string;
    bloodGroup?: string;
    search?: string;
    requesterId?: string;
  }) => {
    const query = new URLSearchParams();
    if (params?.status) query.append('status', params.status);
    if (params?.bloodGroup) query.append('bloodGroup', params.bloodGroup);
    if (params?.search) query.append('search', params.search);
    if (params?.requesterId) query.append('requesterId', params.requesterId);
    const qs = query.toString();
    return api.get<BloodRequest[]>(`/blood-requests${qs ? `?${qs}` : ''}`);
  },

  getById: (id: string) => api.get<BloodRequest>(`/blood-requests/${encodeURIComponent(id)}`),

  updateStatus: (id: string, status: BloodRequestStatus, requesterId?: string) =>
    api.patch<BloodRequest>(`/blood-requests/${id}/status`, { status, requesterId }),

  getNotifications: (userId: string, unreadOnly = false) =>
    api.get<{ notifications: UserNotification[]; unreadCount: number }>(
      `/blood-requests/notifications/${userId}${unreadOnly ? '?unreadOnly=true' : ''}`
    ),

  markNotificationRead: (notificationId: string, userId: string) =>
    api.patch<UserNotification>(`/blood-requests/notifications/${notificationId}/read`, { userId }),

  markAllRead: (userId: string) =>
    api.patch<{ markedCount: number }>(`/blood-requests/notifications/user/${userId}/read-all`, {}),
};
