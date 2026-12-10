import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bell,
  Droplets,
  CheckCheck,
  PhoneCall,
  MapPin,
  User,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import { useRegisteredUser } from '../../context/RegisteredUserContext';
import { Badge } from '../ui/Badge';
import { UserNotification } from '../../types';

export const EmergencyNotificationBell: React.FC = () => {
  const navigate = useNavigate();
  const {
    registeredUser,
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
  } = useRegisteredUser();

  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  if (!registeredUser) return null;

  const handleNotificationClick = (notif: UserNotification) => {
    markAsRead(notif.id);
    setIsOpen(false);
    const reqId = notif.payload?.bloodRequestId || notif.bloodRequestId;
    navigate(reqId ? `/emergency-blood?requestId=${reqId}` : '/emergency-blood');
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="relative p-2 rounded-xl text-slate-600 hover:text-rose-600 hover:bg-rose-50 transition-colors"
        aria-label="Emergency Blood Notifications"
        title="Notifications"
      >
        <Bell className="w-5 h-5" />
        {unreadCount > 0 && (
          <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center shadow-sm animate-pulse">
            {unreadCount > 99 ? '99+' : unreadCount}
          </span>
        )}
      </button>

      {isOpen && (
        <div className="fixed sm:absolute right-2 sm:right-0 left-2 sm:left-auto top-20 sm:top-12 sm:w-96 bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden z-50">
          {/* Header */}
          <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
            <div>
              <h4 className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                <Droplets className="w-4 h-4 text-rose-600" />
                Notifications ({unreadCount} unread)
              </h4>
              <p className="text-[10px] text-slate-500">
                Real-time emergency blood alerts & updates
              </p>
            </div>
            {unreadCount > 0 && (
              <button
                type="button"
                onClick={() => markAllAsRead()}
                className="text-[11px] font-bold text-royal-600 hover:text-royal-800 flex items-center gap-1"
              >
                <CheckCheck className="w-3.5 h-3.5" /> Mark all read
              </button>
            )}
          </div>

          {/* Notifications List */}
          <div className="max-h-96 overflow-y-auto divide-y divide-slate-100">
            {notifications.length === 0 ? (
              <div className="py-10 px-4 text-center text-xs text-slate-400">
                <Bell className="w-7 h-7 text-slate-300 mx-auto mb-2" />
                No notifications yet. Priority emergency blood alerts will appear here in real time.
              </div>
            ) : (
              notifications.slice(0, 20).map((notif) => {
                const payload = notif.payload;
                const reqStatus = notif.bloodRequest?.status || payload?.status || 'ACTIVE';
                const isFulfilled = notif.type === 'BLOOD_REQUEST_FULFILLED' || reqStatus === 'FULFILLED';
                const isCancelled = notif.type === 'BLOOD_REQUEST_CANCELLED' || reqStatus === 'CANCELLED';

                return (
                  <div
                    key={notif.id}
                    onClick={() => handleNotificationClick(notif)}
                    className={`p-3.5 cursor-pointer transition-colors hover:bg-slate-50 space-y-2 ${
                      !notif.isRead ? 'bg-rose-50/40' : 'bg-white'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        {!notif.isRead && (
                          <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0"></span>
                        )}
                        <span className="text-xs font-black text-slate-900">
                          {notif.title}
                        </span>
                        {!isFulfilled && !isCancelled && (
                          <Badge variant="danger" className="text-[9px] font-black">
                            {payload?.urgency || 'URGENT'}
                          </Badge>
                        )}
                        {isFulfilled && (
                          <Badge variant="success" className="text-[9px] font-black">
                            FULFILLED
                          </Badge>
                        )}
                      </div>
                      <span className="text-[10px] text-slate-400 shrink-0">
                        {new Date(notif.createdAt).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                    </div>

                    {notif.matchReason && !isFulfilled && !isCancelled && (
                      <div className="text-[10px] font-bold text-amber-800 bg-amber-100 px-2 py-0.5 rounded inline-block">
                        Priority Match: {notif.matchReason}
                      </div>
                    )}

                    {payload ? (
                      <div className="text-[11px] text-slate-700 space-y-0.5 bg-slate-50/80 p-2.5 rounded-xl border border-slate-200/70">
                        <div className="flex items-center justify-between">
                          <span className="font-black text-rose-700">
                            {payload.bloodGroup} Blood Group
                          </span>
                          <span className="font-bold text-slate-700">
                            Units Required: {payload.unitsRequired}
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <User className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>
                            Patient: <strong className="text-slate-900">{payload.patientName}</strong>
                          </span>
                        </div>
                        <div className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                          <span>
                            Location: <strong className="text-slate-900">{payload.hospitalLocation}</strong>
                          </span>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="font-mono font-bold text-slate-800">
                            Contact: {payload.contactPhone}
                          </span>
                          {!isFulfilled && !isCancelled && (
                            <a
                              href={`tel:${payload.contactPhone}`}
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-bold text-[10px]"
                            >
                              <PhoneCall className="w-3 h-3" /> Contact Requester
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <p className="text-[11px] text-slate-600">{notif.message}</p>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <div className="p-2.5 bg-slate-50 border-t border-slate-200 text-center">
            <button
              type="button"
              onClick={() => {
                setIsOpen(false);
                navigate('/emergency-blood');
              }}
              className="text-xs font-extrabold text-rose-600 hover:text-rose-700 inline-flex items-center gap-1"
            >
              Open Emergency Blood Center <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
