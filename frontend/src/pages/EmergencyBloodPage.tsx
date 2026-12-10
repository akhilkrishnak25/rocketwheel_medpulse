import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Droplets,
  Plus,
  Search,
  PhoneCall,
  MapPin,
  User,
  CheckCircle2,
  XCircle,
  Bell,
  Clock,
  AlertTriangle,
  Copy,
  MessageCircle,
  CheckCheck,
  X,
  UserCheck,
} from 'lucide-react';
import { bloodRequestApi } from '../api/bloodRequest.api';
import { useRegisteredUser } from '../context/RegisteredUserContext';
import { Button } from '../components/ui/Button';
import { Badge } from '../components/ui/Badge';
import { Card, CardContent } from '../components/ui/Card';
import { Modal } from '../components/ui/Modal';
import { useToast } from '../components/ui/Toast';
import { BloodRequest, UserNotification } from '../types';
import { openExternalUrl } from '../utils/platform';

const BLOOD_GROUPS = ['ALL', 'O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];
const SELECTABLE_BLOOD_GROUPS = ['O+', 'O-', 'A+', 'A-', 'B+', 'B-', 'AB+', 'AB-'];

export const EmergencyBloodPage: React.FC = () => {
  const toast = useToast();
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const focusRequestId = searchParams.get('requestId');
  const shouldAutoRaise = searchParams.get('raise') === '1';

  const {
    registeredUser,
    isLoadingProfile,
    openSetupModal,
    openEditModal,
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    refreshNotifications,
  } = useRegisteredUser();

  const [activeTab, setActiveTab] = useState<'requests' | 'notifications'>('requests');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'FULFILLED' | 'CANCELLED'>('ACTIVE');
  const [bloodFilter, setBloodFilter] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [unreadOnlyFilter, setUnreadOnlyFilter] = useState(false);

  // Create Request Modal
  const [isRaiseOpen, setIsRaiseOpen] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [bloodGroup, setBloodGroup] = useState('O+');
  const [hospitalLocation, setHospitalLocation] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [unitsRequired, setUnitsRequired] = useState('2');
  const [urgency, setUrgency] = useState<'URGENT' | 'CRITICAL' | 'HIGH'>('URGENT');
  const [description, setDescription] = useState('');

  // Detail Modal for clicking a request or notification
  const [selectedRequest, setSelectedRequest] = useState<BloodRequest | null>(null);

  useEffect(() => {
    if (shouldAutoRaise && !isLoadingProfile) {
      if (registeredUser) {
        setIsRaiseOpen(true);
        const next = new URLSearchParams(searchParams);
        next.delete('raise');
        setSearchParams(next, { replace: true });
      } else {
        openSetupModal();
      }
    }
  }, [shouldAutoRaise, isLoadingProfile, registeredUser]);

  useEffect(() => {
    if (registeredUser?.mobileNumber && !contactPhone) {
      setContactPhone(registeredUser.mobileNumber);
    }
    if (registeredUser?.location && !hospitalLocation) {
      setHospitalLocation(registeredUser.location);
    }
  }, [registeredUser]);

  const { data: requests = [], isLoading: requestsLoading } = useQuery({
    queryKey: ['blood-requests', statusFilter, bloodFilter, searchQuery],
    queryFn: () =>
      bloodRequestApi.list({
        status: statusFilter,
        bloodGroup: bloodFilter,
        search: searchQuery || undefined,
      }),
    refetchInterval: 15000,
  });

  // Load focused request from URL (?requestId=...) when clicking a notification
  useEffect(() => {
    if (!focusRequestId) return;
    const match = requests.find((r) => r.id === focusRequestId || r.requestCode === focusRequestId);
    if (match) {
      setSelectedRequest(match);
    } else {
      bloodRequestApi
        .getById(focusRequestId)
        .then((res) => setSelectedRequest(res))
        .catch(() => {});
    }
  }, [focusRequestId, requests]);

  const createMutation = useMutation({
    mutationFn: (payload: any) => bloodRequestApi.create(payload),
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ['blood-requests'] });
      refreshNotifications();
      const stats = res.broadcastStats;
      const priorityCount =
        stats.priorityBothCount + stats.priorityBloodCount + stats.priorityLocationCount;
      toast.success(
        'Emergency Blood Request Sent!',
        `Alerted ${stats.totalUsersNotified} registered user(s)${
          priorityCount > 0 ? ` (${priorityCount} matching blood group/location prioritized)` : ''
        }.`
      );
      setIsRaiseOpen(false);
      setPatientName('');
      setDescription('');
      setUnitsRequired('2');
      setStatusFilter('ACTIVE');
    },
    onError: (err: any) => {
      toast.error('Request Failed', err.message || 'Could not raise emergency blood request');
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: 'FULFILLED' | 'CANCELLED' }) =>
      bloodRequestApi.updateStatus(id, status, registeredUser?.id),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['blood-requests'] });
      refreshNotifications();
      if (selectedRequest?.id === updated.id) {
        setSelectedRequest(updated);
      }
      toast.success(
        updated.status === 'FULFILLED' ? 'Request Marked Fulfilled!' : 'Request Cancelled',
        updated.status === 'FULFILLED'
          ? 'All registered users have been automatically notified.'
          : 'The blood request status has been updated.'
      );
    },
    onError: (err: any) => {
      toast.error('Update Failed', err.message || 'Could not update request status');
    },
  });

  const handleOpenRaiseModal = () => {
    if (!registeredUser) {
      toast.info('Complete Profile Setup', 'Please enter your name and mobile number first.');
      openSetupModal();
      return;
    }
    if (!contactPhone) setContactPhone(registeredUser.mobileNumber);
    setIsRaiseOpen(true);
  };

  const handleSubmitRequest = (e: React.FormEvent) => {
    e.preventDefault();
    if (!registeredUser) {
      openSetupModal();
      return;
    }
    createMutation.mutate({
      requesterId: registeredUser.id,
      patientName: patientName.trim(),
      bloodGroup,
      hospitalLocation: hospitalLocation.trim(),
      contactPhone: contactPhone.replace(/\D/g, '').slice(-10),
      unitsRequired: Number(unitsRequired) || 1,
      urgency,
      description: description.trim() || null,
    });
  };

  const handleCopyPhone = (phone: string) => {
    navigator.clipboard?.writeText(phone);
    toast.success('Copied', `Contact number ${phone} copied to clipboard`);
  };

  const handleWhatsAppContact = (req: BloodRequest) => {
    const cleanPhone = req.contactPhone.replace(/\D/g, '').slice(-10);
    const msg = `Hello ${req.requesterName}, I saw your emergency blood request (#${req.requestCode}) on MedPulse for ${req.bloodGroup} blood (${req.unitsRequired} units) at ${req.hospitalLocation} for patient ${req.patientName}. I would like to help.`;
    openExternalUrl(`https://api.whatsapp.com/send?phone=91${cleanPhone}&text=${encodeURIComponent(msg)}`);
  };

  const displayedNotifications = unreadOnlyFilter
    ? notifications.filter((n) => !n.isRead)
    : notifications;

  const closeDetailModal = () => {
    setSelectedRequest(null);
    if (focusRequestId) {
      const next = new URLSearchParams(searchParams);
      next.delete('requestId');
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        {/* HERO BANNER */}
        <div className="bg-gradient-to-r from-rose-700 via-red-700 to-rose-900 text-white rounded-3xl p-7 sm:p-10 shadow-xl relative overflow-hidden">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 relative z-10">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/15 text-rose-100 text-xs font-bold border border-white/15">
                <Droplets className="w-4 h-4 text-amber-300 animate-pulse" />
                <span>Real-Time Socket.IO Emergency Blood Network</span>
              </div>
              <h1 className="text-3xl sm:text-4xl font-black tracking-tight">
                Emergency Blood Request & Donor Alerts
              </h1>
              <p className="text-rose-100 text-xs sm:text-sm leading-relaxed">
                Raise urgent blood requests in seconds. Matching blood groups and nearby locations are prioritized first, with instant fallback alerts sent to every registered MedPulse user.
              </p>

              {registeredUser ? (
                <div className="inline-flex flex-wrap items-center gap-2 bg-white/10 border border-white/20 rounded-2xl px-3.5 py-2 text-xs">
                  <UserCheck className="w-4 h-4 text-emerald-300" />
                  <span>
                    Registered as <strong>{registeredUser.fullName}</strong> ({registeredUser.mobileNumber})
                    {registeredUser.bloodGroup ? ` • ${registeredUser.bloodGroup}` : ''}
                    {registeredUser.location ? ` • ${registeredUser.location}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={openEditModal}
                    className="underline text-amber-300 hover:text-white font-bold ml-1"
                  >
                    Edit Profile
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={openSetupModal}
                  className="inline-flex items-center gap-2 bg-amber-400 text-slate-950 font-black px-4 py-2 rounded-xl text-xs shadow-md hover:bg-amber-300"
                >
                  Complete Quick Profile Setup to Participate
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row lg:flex-col gap-3 shrink-0">
              <Button
                size="lg"
                onClick={handleOpenRaiseModal}
                className="bg-white text-rose-700 hover:bg-rose-50 font-black shadow-xl px-6 py-3.5 text-sm"
              >
                <Plus className="w-5 h-5 mr-1.5" /> Raise Emergency Blood Request
              </Button>
            </div>
          </div>
        </div>

        {/* NAVIGATION TABS */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex bg-slate-200/80 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setActiveTab('requests')}
              className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'requests' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Droplets className="w-4 h-4" />
              Blood Requests Feed ({requests.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('notifications')}
              className={`px-4 py-2 rounded-lg transition-colors flex items-center gap-1.5 ${
                activeTab === 'notifications' ? 'bg-white text-rose-700 shadow-xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Bell className="w-4 h-4" />
              My Notification History
              {unreadCount > 0 && (
                <span className="bg-rose-600 text-white px-1.5 py-0.2 rounded-full text-[10px]">
                  {unreadCount}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* TAB 1: BLOOD REQUESTS FEED */}
        {activeTab === 'requests' && (
          <div className="space-y-5">
            {/* Filters Bar */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search by patient name, hospital/location, contact, or request ID..."
                    className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-rose-500"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <div className="flex gap-1.5">
                  {(['ACTIVE', 'FULFILLED', 'CANCELLED', 'ALL'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setStatusFilter(st)}
                      className={`px-3 py-2 rounded-xl text-xs font-bold transition-colors ${
                        statusFilter === st
                          ? 'bg-rose-600 text-white shadow-xs'
                          : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      {st === 'ALL' ? 'All' : st}
                    </button>
                  ))}
                </div>
              </div>

              {/* Blood Group Pills */}
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1 text-xs">
                {BLOOD_GROUPS.map((bg) => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setBloodFilter(bg)}
                    className={`px-3 py-1 rounded-lg font-extrabold whitespace-nowrap transition-colors ${
                      bloodFilter === bg
                        ? 'bg-slate-900 text-white'
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    {bg === 'ALL' ? 'All Blood Groups' : bg}
                  </button>
                ))}
              </div>
            </div>

            {/* Cards Grid */}
            {requestsLoading ? (
              <div className="py-16 text-center text-xs text-slate-400 bg-white rounded-2xl border border-slate-200">
                Loading live emergency blood requests...
              </div>
            ) : requests.length === 0 ? (
              <div className="py-16 text-center text-xs text-slate-500 bg-white rounded-2xl border border-dashed border-slate-200 space-y-2">
                <Droplets className="w-8 h-8 text-slate-300 mx-auto" />
                <p className="font-bold text-slate-700">No {statusFilter === 'ALL' ? '' : statusFilter.toLowerCase()} blood requests found.</p>
                <p>If someone urgently needs blood, click "Raise Emergency Blood Request" above.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {requests.map((req) => {
                  const isOwner = registeredUser?.id === req.requesterId;
                  const isActive = req.status === 'ACTIVE';
                  const isFulfilled = req.status === 'FULFILLED';

                  return (
                    <Card
                      key={req.id}
                      className={`rounded-2xl border shadow-sm overflow-hidden flex flex-col justify-between transition-shadow hover:shadow-md ${
                        isActive ? 'border-rose-200 bg-white' : 'border-slate-200 bg-slate-50/60'
                      }`}
                    >
                      <div className="p-5 space-y-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-black text-base shadow-xs">
                              {req.bloodGroup}
                            </span>
                            <div>
                              <span className="font-mono text-[10px] font-bold text-slate-400 block">
                                #{req.requestCode}
                              </span>
                              <div className="flex items-center gap-1.5 mt-0.5">
                                {isActive && (
                                  <Badge variant="danger" className="text-[9px] font-black">
                                    {req.urgency || 'URGENT'}
                                  </Badge>
                                )}
                                <Badge
                                  variant={
                                    isActive ? 'warning' : isFulfilled ? 'success' : 'default'
                                  }
                                  className="text-[9px] font-black"
                                >
                                  {req.status}
                                </Badge>
                              </div>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-[10px] text-slate-400 block font-semibold">Units Needed</span>
                            <span className="text-lg font-black text-slate-900">{req.unitsRequired}</span>
                          </div>
                        </div>

                        <div className="space-y-1.5 text-xs pt-1 border-t border-slate-100">
                          <div className="flex items-center gap-2">
                            <User className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                            <span>
                              Patient: <strong className="text-slate-900">{req.patientName}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                            <span>
                              Location: <strong className="text-slate-900">{req.hospitalLocation}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <PhoneCall className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span>
                              Contact: <strong className="font-mono text-slate-900">{req.contactPhone}</strong>
                            </span>
                          </div>
                          <div className="flex items-center gap-2 text-[11px] text-slate-400">
                            <Clock className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              Raised by {req.requesterName} • {new Date(req.createdAt).toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>

                        {req.description && (
                          <p className="text-[11px] text-slate-600 bg-slate-50 p-2.5 rounded-xl border border-slate-200/70">
                            {req.description}
                          </p>
                        )}
                      </div>

                      <div className="px-5 pb-4 pt-2 border-t border-slate-100 space-y-2">
                        <div className="flex gap-2">
                          <a
                            href={`tel:${req.contactPhone}`}
                            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs"
                          >
                            <PhoneCall className="w-3.5 h-3.5" /> Contact Requester
                          </a>
                          <button
                            type="button"
                            onClick={() => handleWhatsAppContact(req)}
                            className="px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-xs inline-flex items-center gap-1"
                            title="Message on WhatsApp"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedRequest(req)}
                            className="px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs"
                          >
                            Details
                          </button>
                        </div>

                        {isOwner && isActive && (
                          <div className="flex gap-2 pt-1">
                            <Button
                              size="sm"
                              onClick={() => statusMutation.mutate({ id: req.id, status: 'FULFILLED' })}
                              isLoading={statusMutation.isPending}
                              className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 mr-1" /> Mark Fulfilled
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => statusMutation.mutate({ id: req.id, status: 'CANCELLED' })}
                              isLoading={statusMutation.isPending}
                              className="text-rose-600 border-rose-200 hover:bg-rose-50 font-bold text-xs"
                            >
                              <XCircle className="w-3.5 h-3.5 mr-1" /> Cancel
                            </Button>
                          </div>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: USER NOTIFICATION HISTORY */}
        {activeTab === 'notifications' && (
          <Card className="rounded-2xl border-slate-200 shadow-sm overflow-hidden">
            <div className="p-5 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
              <div>
                <h2 className="text-sm font-black text-slate-900 flex items-center gap-2">
                  <Bell className="w-4 h-4 text-rose-600" />
                  Emergency Notification History ({notifications.length})
                </h2>
                <p className="text-xs text-slate-500">
                  Priority blood & location matches appear with highlighted badges
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setUnreadOnlyFilter((p) => !p)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                    unreadOnlyFilter
                      ? 'bg-rose-600 text-white border-rose-600'
                      : 'bg-white text-slate-600 border-slate-200'
                  }`}
                >
                  {unreadOnlyFilter ? 'Showing Unread Only' : 'Unread Only'}
                </button>
                {unreadCount > 0 && (
                  <Button size="sm" variant="outline" onClick={markAllAsRead} className="text-xs font-bold">
                    <CheckCheck className="w-3.5 h-3.5 mr-1" /> Mark All Read
                  </Button>
                )}
              </div>
            </div>

            <CardContent className="p-0 divide-y divide-slate-100">
              {!registeredUser ? (
                <div className="py-12 text-center text-xs text-slate-500 space-y-2">
                  <p>Complete your quick profile setup to receive and view real-time notifications.</p>
                  <Button size="sm" onClick={openSetupModal}>
                    Complete Setup
                  </Button>
                </div>
              ) : displayedNotifications.length === 0 ? (
                <div className="py-12 text-center text-xs text-slate-400">
                  No notifications in your history yet.
                </div>
              ) : (
                displayedNotifications.map((notif: UserNotification) => {
                  const p = notif.payload;
                  const reqStatus = notif.bloodRequest?.status || p?.status || 'ACTIVE';
                  const isFulfilled = notif.type === 'BLOOD_REQUEST_FULFILLED' || reqStatus === 'FULFILLED';

                  return (
                    <div
                      key={notif.id}
                      onClick={() => {
                        markAsRead(notif.id);
                        if (notif.bloodRequest) {
                          setSelectedRequest(notif.bloodRequest);
                        } else if (p?.bloodRequestId) {
                          bloodRequestApi.getById(p.bloodRequestId).then(setSelectedRequest).catch(() => {});
                        }
                      }}
                      className={`p-4 sm:p-5 cursor-pointer hover:bg-slate-50 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 ${
                        !notif.isRead ? 'bg-rose-50/40' : 'bg-white'
                      }`}
                    >
                      <div className="space-y-1.5 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          {!notif.isRead && (
                            <span className="w-2.5 h-2.5 rounded-full bg-rose-600 shrink-0"></span>
                          )}
                          <span className="font-black text-sm text-slate-900">{notif.title}</span>
                          {!isFulfilled && (
                            <Badge variant="danger" className="text-[10px]">
                              {p?.urgency || 'URGENT'}
                            </Badge>
                          )}
                          {notif.matchReason && !isFulfilled && (
                            <Badge variant="gold" className="text-[10px]">
                              Priority: {notif.matchReason}
                            </Badge>
                          )}
                          <Badge
                            variant={reqStatus === 'FULFILLED' ? 'success' : reqStatus === 'ACTIVE' ? 'warning' : 'default'}
                            className="text-[10px]"
                          >
                            {reqStatus}
                          </Badge>
                        </div>

                        {p ? (
                          <div className="text-xs text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
                            <span className="font-black text-rose-700">{p.bloodGroup} Blood Group</span>
                            <span>Patient: <strong>{p.patientName}</strong></span>
                            <span>Location: <strong>{p.hospitalLocation}</strong></span>
                            <span>Units Required: <strong>{p.unitsRequired}</strong></span>
                            <span>Contact: <strong className="font-mono">{p.contactPhone}</strong></span>
                          </div>
                        ) : (
                          <p className="text-xs text-slate-600">{notif.message}</p>
                        )}

                        <div className="text-[11px] text-slate-400">
                          {new Date(notif.createdAt).toLocaleString('en-IN')}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {p?.contactPhone && reqStatus === 'ACTIVE' && (
                          <a
                            href={`tel:${p.contactPhone}`}
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs"
                          >
                            <PhoneCall className="w-3.5 h-3.5" /> Contact Requester
                          </a>
                        )}
                        {!notif.isRead && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation();
                              markAsRead(notif.id);
                            }}
                            className="text-xs"
                          >
                            Mark Read
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* RAISE EMERGENCY BLOOD REQUEST MODAL */}
      <Modal
        isOpen={isRaiseOpen}
        onClose={() => setIsRaiseOpen(false)}
        title="Raise Emergency Blood Request"
        maxWidth="lg"
      >
        <form onSubmit={handleSubmitRequest} className="space-y-4 text-xs">
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              This request immediately broadcasts real-time alerts to all registered users, prioritizing matching blood groups & locations. Duplicate/spam requests are blocked automatically.
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Patient Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="e.g. Ravi Kumar"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Required Blood Group <span className="text-rose-500">*</span>
              </label>
              <select
                value={bloodGroup}
                onChange={(e) => setBloodGroup(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold bg-white"
                required
              >
                {SELECTABLE_BLOOD_GROUPS.map((bg) => (
                  <option key={bg} value={bg}>
                    {bg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Hospital / Location <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              value={hospitalLocation}
              onChange={(e) => setHospitalLocation(e.target.value)}
              placeholder="e.g. KIMS Hospital, Vizag"
              className="w-full px-3 py-2 rounded-xl border border-slate-200 font-medium"
              required
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Contact Phone <span className="text-rose-500">*</span>
              </label>
              <input
                type="tel"
                maxLength={10}
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                placeholder="9876543210"
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-mono font-bold"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                Units Required <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                min={1}
                max={20}
                value={unitsRequired}
                onChange={(e) => setUnitsRequired(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold"
                required
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">Urgency</label>
              <select
                value={urgency}
                onChange={(e) => setUrgency(e.target.value as any)}
                className="w-full px-3 py-2 rounded-xl border border-slate-200 font-bold bg-white"
              >
                <option value="URGENT">URGENT</option>
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block font-bold text-slate-700 mb-1">
              Emergency Description <span className="text-slate-400 font-normal">(Optional)</span>
            </label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ward / ICU number, surgery timing, replacement donor details..."
              className="w-full px-3 py-2 rounded-xl border border-slate-200"
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
            <Button type="button" variant="outline" onClick={() => setIsRaiseOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              isLoading={createMutation.isPending}
              className="bg-rose-600 hover:bg-rose-700 text-white font-extrabold"
            >
              Broadcast Emergency Request
            </Button>
          </div>
        </form>
      </Modal>

      {/* REQUEST DETAIL MODAL (WHEN CLICKING NOTIFICATION OR DETAILS) */}
      <Modal
        isOpen={Boolean(selectedRequest)}
        onClose={closeDetailModal}
        title={selectedRequest ? `Emergency Blood Request #${selectedRequest.requestCode}` : ''}
        maxWidth="md"
      >
        {selectedRequest && (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between bg-rose-50 border border-rose-200 rounded-2xl p-4">
              <div>
                <span className="text-[10px] font-bold uppercase text-rose-600 block">
                  Required Blood Group
                </span>
                <span className="text-3xl font-black text-rose-700">{selectedRequest.bloodGroup}</span>
              </div>
              <div className="text-right space-y-1">
                <Badge
                  variant={
                    selectedRequest.status === 'ACTIVE'
                      ? 'danger'
                      : selectedRequest.status === 'FULFILLED'
                      ? 'success'
                      : 'default'
                  }
                >
                  {selectedRequest.status}
                </Badge>
                <div className="font-bold text-slate-800">
                  {selectedRequest.unitsRequired} Unit(s) Needed
                </div>
              </div>
            </div>

            <div className="space-y-2 bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div className="flex justify-between">
                <span className="text-slate-500">Patient Name:</span>
                <strong className="text-slate-900">{selectedRequest.patientName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Hospital / Location:</span>
                <strong className="text-slate-900 text-right">{selectedRequest.hospitalLocation}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Contact Number:</span>
                <strong className="font-mono text-slate-900">{selectedRequest.contactPhone}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Requested By:</span>
                <strong className="text-slate-900">{selectedRequest.requesterName}</strong>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-500">Posted On:</span>
                <span className="text-slate-700">
                  {new Date(selectedRequest.createdAt).toLocaleString('en-IN')}
                </span>
              </div>
            </div>

            {selectedRequest.description && (
              <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-200 text-slate-700">
                <strong className="block text-amber-900 mb-0.5">Emergency Details:</strong>
                {selectedRequest.description}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2">
              <a
                href={`tel:${selectedRequest.contactPhone}`}
                className="sm:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold"
              >
                <PhoneCall className="w-4 h-4" /> Call {selectedRequest.contactPhone}
              </a>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleCopyPhone(selectedRequest.contactPhone)}
                className="font-bold"
              >
                <Copy className="w-3.5 h-3.5 mr-1" /> Copy
              </Button>
            </div>

            {registeredUser?.id === selectedRequest.requesterId && selectedRequest.status === 'ACTIVE' && (
              <div className="flex gap-2 pt-2 border-t border-slate-100">
                <Button
                  size="sm"
                  onClick={() => statusMutation.mutate({ id: selectedRequest.id, status: 'FULFILLED' })}
                  isLoading={statusMutation.isPending}
                  className="flex-1 bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  <CheckCircle2 className="w-4 h-4 mr-1" /> Mark Request Fulfilled
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => statusMutation.mutate({ id: selectedRequest.id, status: 'CANCELLED' })}
                  isLoading={statusMutation.isPending}
                  className="text-rose-600 border-rose-200 hover:bg-rose-50 font-bold"
                >
                  Cancel Request
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
};
