import { api } from './client';
import { RegisteredUser } from '../types';

export const publicUserApi = {
  registerOrRetrieve: (data: {
    fullName: string;
    mobileNumber: string;
    bloodGroup?: string | null;
    location?: string | null;
  }) => api.post<RegisteredUser>('/public-users/register', data),

  getProfile: (id: string) => api.get<RegisteredUser>(`/public-users/profile/${id}`),

  updateProfile: (
    id: string,
    data: {
      fullName?: string;
      mobileNumber?: string;
      bloodGroup?: string | null;
      location?: string | null;
    }
  ) => api.patch<RegisteredUser>(`/public-users/profile/${id}`, data),
};
