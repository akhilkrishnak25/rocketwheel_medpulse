import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { useLocation } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { io, Socket } from 'socket.io-client';
import { publicUserApi } from '../api/publicUser.api';
import { bloodRequestApi } from '../api/bloodRequest.api';
import { API_BASE_URL } from '../api/client';
import { DEFAULT_PRODUCTION_BACKEND, isNativeApp } from '../utils/platform';
import { RegisteredUser, UserNotification } from '../types';

const REGISTERED_USER_STORAGE_KEY = 'medpulse_registered_user_id';

function getSocketBaseUrl(): string | undefined {
  if (API_BASE_URL.startsWith('http://') || API_BASE_URL.startsWith('https://')) {
    return API_BASE_URL.replace(/\/api\/?$/, '');
  }
  if (
    isNativeApp() ||
    (typeof window !== 'undefined' && window.location.hostname.includes('.onrender.com'))
  ) {
    return DEFAULT_PRODUCTION_BACKEND;
  }
  return undefined; // Uses current origin + Vite /socket.io proxy in local dev
}

function isStaffPortalPath(pathname: string): boolean {
  return (
    pathname.startsWith('/staff') ||
    pathname.startsWith('/admin') ||
    pathname.startsWith('/doctor-dashboard') ||
    pathname.startsWith('/super-admin') ||
    pathname.startsWith('/support-staff') ||
    pathname.startsWith('/lab-technician') ||
    pathname.startsWith('/pharmacy')
  );
}

interface RegisteredUserContextType {
  registeredUser: RegisteredUser | null;
  isLoadingProfile: boolean;
  isSetupModalOpen: boolean;
  isEditModalOpen: boolean;
  openSetupModal: () => void;
  closeSetupModal: () => void;
  openEditModal: () => void;
  closeEditModal: () => void;
  registerProfile: (data: {
    fullName: string;
    mobileNumber: string;
    bloodGroup?: string | null;
    location?: string | null;
  }) => Promise<RegisteredUser>;
  updateProfile: (data: {
    fullName?: string;
    mobileNumber?: string;
    bloodGroup?: string | null;
    location?: string | null;
  }) => Promise<RegisteredUser>;
  notifications: UserNotification[];
  unreadCount: number;
  loadingNotifications: boolean;
  refreshNotifications: () => Promise<void>;
  markAsRead: (notificationId: string) => Promise<void>;
  markAllAsRead: () => Promise<void>;
  liveAlert: UserNotification | null;
  dismissLiveAlert: () => void;
}

const RegisteredUserContext = createContext<RegisteredUserContextType | undefined>(undefined);

export const RegisteredUserProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const queryClient = useQueryClient();
  const socketRef = useRef<Socket | null>(null);

  const [registeredUser, setRegisteredUser] = useState<RegisteredUser | null>(null);
  const [isLoadingProfile, setIsLoadingProfile] = useState<boolean>(true);
  const [isSetupModalOpen, setIsSetupModalOpen] = useState<boolean>(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState<boolean>(false);

  const [notifications, setNotifications] = useState<UserNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loadingNotifications, setLoadingNotifications] = useState<boolean>(false);
  const [liveAlert, setLiveAlert] = useState<UserNotification | null>(null);

  // Load saved profile from database on initial visit / subsequent visits
  useEffect(() => {
    const loadSavedProfile = async () => {
      const savedId = localStorage.getItem(REGISTERED_USER_STORAGE_KEY);
      if (!savedId) {
        setIsLoadingProfile(false);
        if (!isStaffPortalPath(location.pathname)) {
          setIsSetupModalOpen(true);
        }
        return;
      }

      try {
        const profile = await publicUserApi.getProfile(savedId);
        setRegisteredUser(profile);
        setIsSetupModalOpen(false);
      } catch {
        // Stored profile ID not found in DB anymore — prompt first-time registration again
        localStorage.removeItem(REGISTERED_USER_STORAGE_KEY);
        setRegisteredUser(null);
        if (!isStaffPortalPath(location.pathname)) {
          setIsSetupModalOpen(true);
        }
      } finally {
        setIsLoadingProfile(false);
      }
    };

    loadSavedProfile();
  }, []);

  // If user navigates to public pages and still hasn't registered, show first-time setup popup
  useEffect(() => {
    if (!isLoadingProfile && !registeredUser && !isStaffPortalPath(location.pathname)) {
      const savedId = localStorage.getItem(REGISTERED_USER_STORAGE_KEY);
      if (!savedId) {
        setIsSetupModalOpen(true);
      }
    }
  }, [location.pathname, isLoadingProfile, registeredUser]);

  const refreshNotifications = useCallback(async () => {
    if (!registeredUser?.id) return;
    setLoadingNotifications(true);
    try {
      const res = await bloodRequestApi.getNotifications(registeredUser.id);
      setNotifications(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // ignore transient errors
    } finally {
      setLoadingNotifications(false);
    }
  }, [registeredUser?.id]);

  // Connect Socket.IO & fetch notification history whenever registeredUser is active
  useEffect(() => {
    if (!registeredUser?.id) {
      setNotifications([]);
      setUnreadCount(0);
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      return;
    }

    refreshNotifications();

    const baseUrl = getSocketBaseUrl();
    const socket = io(baseUrl || window.location.origin, {
      auth: { userId: registeredUser.id },
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('register_user', { userId: registeredUser.id });
    });

    socket.on('blood_request:notification', (data: { notification: UserNotification }) => {
      const incoming = data?.notification;
      if (!incoming) return;

      setNotifications((prev) => {
        if (prev.some((n) => n.id === incoming.id)) return prev;
        return [incoming, ...prev];
      });
      setUnreadCount((prev) => prev + 1);
      queryClient.invalidateQueries({ queryKey: ['blood-requests'] });

      // Show real-time live alert card for incoming notifications
      setLiveAlert(incoming);
    });

    socket.on('blood_request:list_changed', () => {
      queryClient.invalidateQueries({ queryKey: ['blood-requests'] });
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [registeredUser?.id, refreshNotifications, queryClient]);

  const registerProfile = async (data: {
    fullName: string;
    mobileNumber: string;
    bloodGroup?: string | null;
    location?: string | null;
  }): Promise<RegisteredUser> => {
    const user = await publicUserApi.registerOrRetrieve(data);
    localStorage.setItem(REGISTERED_USER_STORAGE_KEY, user.id);
    setRegisteredUser(user);
    setIsSetupModalOpen(false);
    return user;
  };

  const updateProfile = async (data: {
    fullName?: string;
    mobileNumber?: string;
    bloodGroup?: string | null;
    location?: string | null;
  }): Promise<RegisteredUser> => {
    if (!registeredUser?.id) {
      throw new Error('No registered profile found');
    }
    const updated = await publicUserApi.updateProfile(registeredUser.id, data);
    setRegisteredUser(updated);
    setIsEditModalOpen(false);
    return updated;
  };

  const markAsRead = async (notificationId: string) => {
    if (!registeredUser?.id) return;
    const target = notifications.find((n) => n.id === notificationId);
    if (target?.isRead) return;

    setNotifications((prev) =>
      prev.map((n) => (n.id === notificationId ? { ...n, isRead: true } : n))
    );
    setUnreadCount((prev) => Math.max(0, prev - 1));

    try {
      await bloodRequestApi.markNotificationRead(notificationId, registeredUser.id);
    } catch {
      refreshNotifications();
    }
  };

  const markAllAsRead = async () => {
    if (!registeredUser?.id) return;
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    try {
      await bloodRequestApi.markAllRead(registeredUser.id);
    } catch {
      refreshNotifications();
    }
  };

  return (
    <RegisteredUserContext.Provider
      value={{
        registeredUser,
        isLoadingProfile,
        isSetupModalOpen,
        isEditModalOpen,
        openSetupModal: () => setIsSetupModalOpen(true),
        closeSetupModal: () => setIsSetupModalOpen(false),
        openEditModal: () => setIsEditModalOpen(true),
        closeEditModal: () => setIsEditModalOpen(false),
        registerProfile,
        updateProfile,
        notifications,
        unreadCount,
        loadingNotifications,
        refreshNotifications,
        markAsRead,
        markAllAsRead,
        liveAlert,
        dismissLiveAlert: () => setLiveAlert(null),
      }}
    >
      {children}
    </RegisteredUserContext.Provider>
  );
};

export const useRegisteredUser = () => {
  const ctx = useContext(RegisteredUserContext);
  if (!ctx) {
    throw new Error('useRegisteredUser must be used within a RegisteredUserProvider');
  }
  return ctx;
};
