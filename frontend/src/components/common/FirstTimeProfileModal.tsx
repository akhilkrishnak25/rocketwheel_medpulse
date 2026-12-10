import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  UserCheck,
  Phone,
  User,
  Droplets,
  MapPin,
  X,
  AlertCircle,
  PhoneCall,
  CheckCircle2,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';
import { useRegisteredUser } from '../../context/RegisteredUserContext';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { useToast } from '../ui/Toast';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

export const FirstTimeProfileModal: React.FC = () => {
  const navigate = useNavigate();
  const toast = useToast();
  const {
    registeredUser,
    isSetupModalOpen,
    isEditModalOpen,
    closeEditModal,
    registerProfile,
    updateProfile,
    liveAlert,
    dismissLiveAlert,
    markAsRead,
  } = useRegisteredUser();

  // First-Time Setup State
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [location, setLocation] = useState('');
  const [setupError, setSetupError] = useState<string | null>(null);
  const [isSavingSetup, setIsSavingSetup] = useState(false);

  // Edit Profile State
  const [editName, setEditName] = useState('');
  const [editMobile, setEditMobile] = useState('');
  const [editBloodGroup, setEditBloodGroup] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  useEffect(() => {
    if (isEditModalOpen && registeredUser) {
      setEditName(registeredUser.fullName || '');
      setEditMobile(registeredUser.mobileNumber || '');
      setEditBloodGroup(registeredUser.bloodGroup || '');
      setEditLocation(registeredUser.location || '');
      setEditError(null);
    }
  }, [isEditModalOpen, registeredUser]);

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError(null);

    const cleanName = fullName.trim();
    const cleanMobile = mobileNumber.replace(/\D/g, '').slice(-10);

    if (cleanName.length < 2) {
      setSetupError('Please enter your Full Name (minimum 2 characters).');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setSetupError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setIsSavingSetup(true);
    try {
      const saved = await registerProfile({
        fullName: cleanName,
        mobileNumber: cleanMobile,
        bloodGroup: bloodGroup || null,
        location: location.trim() || null,
      });
      toast.success('Profile Saved!', `Welcome to MedPulse, ${saved.fullName}.`);
    } catch (err: any) {
      setSetupError(err?.message || 'Failed to save your profile.');
    } finally {
      setIsSavingSetup(false);
    }
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);

    const cleanName = editName.trim();
    const cleanMobile = editMobile.replace(/\D/g, '').slice(-10);

    if (cleanName.length < 2) {
      setEditError('Full Name must be at least 2 characters.');
      return;
    }
    if (!/^[6-9]\d{9}$/.test(cleanMobile)) {
      setEditError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setIsSavingEdit(true);
    try {
      await updateProfile({
        fullName: cleanName,
        mobileNumber: cleanMobile,
        bloodGroup: editBloodGroup || null,
        location: editLocation.trim() || null,
      });
      toast.success('Profile Updated', 'Your name and contact details have been saved.');
    } catch (err: any) {
      setEditError(err?.message || 'Could not update profile.');
    } finally {
      setIsSavingEdit(false);
    }
  };

  const livePayload = liveAlert?.payload;
  const isFulfilledAlert = liveAlert?.type === 'BLOOD_REQUEST_FULFILLED';
  const isCancelledAlert = liveAlert?.type === 'BLOOD_REQUEST_CANCELLED';

  return (
    <>
      {/* 1. FIRST-TIME USER REGISTRATION / PROFILE SETUP POPUP */}
      {isSetupModalOpen && !registeredUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/70 backdrop-blur-sm animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="first-time-setup-title"
        >
          <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-[#1E20E0] to-[#15179f] text-white p-6 space-y-2">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/15 text-[10px] font-bold uppercase tracking-wider">
                <UserCheck className="w-3.5 h-3.5 text-[#FBA94C]" />
                Quick Profile Setup
              </div>
              <h2 id="first-time-setup-title" className="text-xl font-black tracking-tight">
                Welcome to Rocket Wheel MedPulse
              </h2>
              <p className="text-xs text-blue-100 leading-relaxed">
                Enter your name and mobile number once to personalize your healthcare experience and receive life-saving emergency blood alerts.
              </p>
            </div>

            <form onSubmit={handleSetupSubmit} className="p-6 space-y-4 text-xs">
              {setupError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-semibold">{setupError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Ravi Kumar"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-royal-500"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    maxLength={10}
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="e.g. 9876543210"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-royal-500"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1 border-t border-slate-100">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <Droplets className="w-3.5 h-3.5 text-rose-500" />
                    Blood Group <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <select
                    value={bloodGroup}
                    onChange={(e) => setBloodGroup(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold text-slate-800"
                  >
                    <option value="">Select</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1 flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 text-royal-500" />
                    City / Location <span className="text-slate-400 font-normal">(Optional)</span>
                  </label>
                  <input
                    type="text"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    placeholder="e.g. Vizag"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-medium"
                  />
                </div>
              </div>

              <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                Saved securely in MedPulse. You will not be asked again on future visits.
              </p>

              <Button
                type="submit"
                size="lg"
                isLoading={isSavingSetup}
                className="w-full bg-royal-600 hover:bg-royal-700 text-white font-extrabold py-3 rounded-xl shadow-md"
              >
                Save & Continue <ArrowRight className="w-4 h-4 ml-1.5" />
              </Button>
            </form>
          </div>
        </div>
      )}

      {/* 2. EDIT USER PROFILE MODAL */}
      {isEditModalOpen && registeredUser && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={closeEditModal}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 bg-slate-50">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-xl bg-royal-100 text-royal-700 flex items-center justify-center font-black">
                  {registeredUser.fullName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h3 className="text-sm font-black text-slate-900">My MedPulse Profile</h3>
                  <p className="text-[11px] text-slate-500">Update your name, phone, or donor details</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeEditModal}
                className="p-1.5 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-200/70"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleEditSubmit} className="p-6 space-y-4 text-xs">
              {editError && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <span className="font-semibold">{editError}</span>
                </div>
              )}

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Full Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-royal-500"
                  required
                />
              </div>

              <div>
                <label className="block font-bold text-slate-700 mb-1">
                  Mobile Number <span className="text-rose-500">*</span>
                </label>
                <input
                  type="tel"
                  maxLength={10}
                  value={editMobile}
                  onChange={(e) => setEditMobile(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-slate-200 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-royal-500"
                  required
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-600 mb-1">Blood Group</label>
                  <select
                    value={editBloodGroup}
                    onChange={(e) => setEditBloodGroup(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50 font-semibold"
                  >
                    <option value="">Not specified</option>
                    {BLOOD_GROUPS.map((bg) => (
                      <option key={bg} value={bg}>
                        {bg}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-600 mb-1">City / Location</label>
                  <input
                    type="text"
                    value={editLocation}
                    onChange={(e) => setEditLocation(e.target.value)}
                    placeholder="e.g. Vizag"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 bg-slate-50"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <Button type="button" variant="outline" onClick={closeEditModal}>
                  Cancel
                </Button>
                <Button
                  type="submit"
                  isLoading={isSavingEdit}
                  className="bg-royal-600 hover:bg-royal-700 text-white font-bold"
                >
                  Save Profile
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* 3. REAL-TIME SOCKET.IO EMERGENCY BLOOD ALERT FLOATING TOAST */}
      {liveAlert && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 w-[calc(100vw-2rem)] max-w-sm bg-white rounded-2xl shadow-2xl border-2 border-rose-500 overflow-hidden animate-in slide-in-from-bottom duration-300">
          <div
            className={`px-4 py-2.5 text-white flex items-center justify-between ${
              isFulfilledAlert
                ? 'bg-emerald-600'
                : isCancelledAlert
                ? 'bg-slate-600'
                : 'bg-gradient-to-r from-rose-600 to-red-600'
            }`}
          >
            <div className="flex items-center gap-2 font-black text-xs">
              {isFulfilledAlert ? (
                <CheckCircle2 className="w-4 h-4" />
              ) : (
                <Droplets className="w-4 h-4 animate-pulse" />
              )}
              <span>{liveAlert.title}</span>
              {!isFulfilledAlert && !isCancelledAlert && (
                <span className="bg-amber-400 text-slate-950 px-1.5 py-0.2 rounded text-[10px] font-black uppercase">
                  {livePayload?.urgency || 'URGENT'}
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={dismissLiveAlert}
              className="text-white/80 hover:text-white p-0.5"
              aria-label="Close alert"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="p-4 space-y-2.5 text-xs">
            {liveAlert.matchReason && !isFulfilledAlert && !isCancelledAlert && (
              <Badge variant="gold" className="text-[10px] font-extrabold">
                Priority Match: {liveAlert.matchReason}
              </Badge>
            )}

            {livePayload ? (
              <div className="space-y-1 text-slate-700">
                <div className="flex items-center gap-2">
                  <span className="font-black text-sm text-rose-700 bg-rose-50 border border-rose-200 px-2 py-0.5 rounded-lg">
                    {livePayload.bloodGroup} Blood Group
                  </span>
                  <span className="text-[11px] font-bold text-slate-500">
                    Units Required: <strong className="text-slate-900">{livePayload.unitsRequired}</strong>
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Patient:</span>{' '}
                  <strong className="text-slate-900">{livePayload.patientName}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Location:</span>{' '}
                  <strong className="text-slate-900">{livePayload.hospitalLocation}</strong>
                </div>
                <div>
                  <span className="text-slate-500">Contact:</span>{' '}
                  <strong className="font-mono text-slate-900">{livePayload.contactPhone}</strong>
                </div>
              </div>
            ) : (
              <p className="text-slate-700 font-medium">{liveAlert.message}</p>
            )}

            <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
              {livePayload?.contactPhone && !isFulfilledAlert && !isCancelledAlert && (
                <a
                  href={`tel:${livePayload.contactPhone}`}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shadow-xs"
                >
                  <PhoneCall className="w-3.5 h-3.5" /> Contact Requester
                </a>
              )}
              <button
                type="button"
                onClick={() => {
                  markAsRead(liveAlert.id);
                  dismissLiveAlert();
                  navigate(
                    livePayload?.bloodRequestId
                      ? `/emergency-blood?requestId=${livePayload.bloodRequestId}`
                      : '/emergency-blood'
                  );
                }}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-800 font-bold text-xs"
              >
                View Request
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
