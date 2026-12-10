import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  Users,
  Search,
  ArrowUpDown,
  Eye,
  Phone,
  CalendarClock,
  Copy,
  Check,
  RefreshCw,
  Droplets,
  Bell,
  UserCheck,
  X,
} from 'lucide-react';
import { superAdminApi } from '../../api/superAdmin.api';
import { RegisteredUser } from '../../types';
import { Button } from '../ui/Button';
import { Badge } from '../ui/Badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/Card';
import { Modal } from '../ui/Modal';
import { useToast } from '../ui/Toast';

function formatDateTime(iso: string): string {
  try {
    return new Date(iso).toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return iso;
  }
}

export const SuperAdminRegisteredUsers: React.FC = () => {
  const toast = useToast();
  const [searchTerm, setSearchTerm] = useState('');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const {
    data,
    isLoading,
    isFetching,
    refetch,
  } = useQuery({
    queryKey: ['super-admin-registered-users', searchTerm, sortOrder],
    queryFn: () =>
      superAdminApi.getRegisteredUsers({
        search: searchTerm.trim() || undefined,
        sortOrder,
      }),
    refetchInterval: 15000,
  });

  const { data: userDetail, isLoading: detailLoading } = useQuery({
    queryKey: ['super-admin-registered-user-detail', selectedUserId],
    queryFn: () => superAdminApi.getRegisteredUserDetails(selectedUserId!),
    enabled: Boolean(selectedUserId),
  });

  const users = data?.users || [];
  const totalCount = data?.totalCount ?? 0;
  const filteredCount = data?.filteredCount ?? users.length;
  const todayCount = data?.todayCount ?? 0;

  const handleCopyId = (id: string) => {
    navigator.clipboard?.writeText(id);
    setCopiedId(id);
    toast.success('Copied', 'User ID copied to clipboard.');
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
  };

  return (
    <div className="space-y-5">
      {/* KPI Summary Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-400">
              Total Registered Users
            </span>
            <div className="text-3xl font-black text-royal-600 mt-0.5">{totalCount}</div>
            <span className="text-[11px] text-slate-500">Saved permanently in database</span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-royal-50 text-royal-600 flex items-center justify-center">
            <Users className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-400">
              Registered Today
            </span>
            <div className="text-3xl font-black text-emerald-600 mt-0.5">{todayCount}</div>
            <span className="text-[11px] text-slate-500">New website visitors today</span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
            <UserCheck className="w-6 h-6" />
          </div>
        </div>

        <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex items-center justify-between">
          <div>
            <span className="text-[11px] uppercase font-bold text-slate-400">
              Showing Results
            </span>
            <div className="text-3xl font-black text-slate-900 mt-0.5">{filteredCount}</div>
            <span className="text-[11px] text-slate-500">
              {searchTerm.trim() ? `Filtered by "${searchTerm.trim()}"` : 'All registered customers'}
            </span>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <CalendarClock className="w-6 h-6" />
          </div>
        </div>
      </div>

      {/* Main Table Card */}
      <Card>
        <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2 text-base font-black text-slate-900">
              <Users className="w-4 h-4 text-royal-600" />
              Registered Users ({totalCount})
            </CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">
              Website visitors registered as regular customers (separate from Admin, Doctor & Lab roles).
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search input */}
            <div className="relative min-w-[230px] flex-1 sm:flex-none">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Search by name or mobile..."
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-200 text-xs font-medium focus:outline-none focus:ring-2 focus:ring-royal-500"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => setSearchTerm('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                  aria-label="Clear search"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Sort by registration date */}
            <button
              type="button"
              onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700"
            >
              <ArrowUpDown className="w-3.5 h-3.5 text-royal-600" />
              Registered On: {sortOrder === 'desc' ? 'Newest First' : 'Oldest First'}
            </button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => refetch()}
              isLoading={isFetching}
              className="text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1" />
              Refresh
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {isLoading ? (
            <div className="py-12 text-center text-xs text-slate-400">
              Loading registered users...
            </div>
          ) : users.length === 0 ? (
            <div className="py-12 text-center space-y-2">
              <Users className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-bold text-slate-600">No registered users found</p>
              <p className="text-xs text-slate-400">
                {searchTerm.trim()
                  ? 'Try another name or 10-digit mobile number.'
                  : 'New website visitors who submit the registration popup will appear here.'}
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-y border-slate-200 text-[11px] uppercase tracking-wider text-slate-500 font-bold">
                    <th className="py-3 px-4">User ID</th>
                    <th className="py-3 px-4">Name</th>
                    <th className="py-3 px-4">Mobile Number</th>
                    <th className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => setSortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                        className="inline-flex items-center gap-1 hover:text-royal-700 font-bold"
                      >
                        Registered On
                        <ArrowUpDown className="w-3 h-3" />
                      </button>
                    </th>
                    <th className="py-3 px-4 text-right">Details</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((user: RegisteredUser) => (
                    <tr
                      key={user.id}
                      className="hover:bg-royal-50/30 transition-colors"
                    >
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600">
                        <div className="inline-flex items-center gap-1.5">
                          <span title={user.id} className="bg-slate-100 px-2 py-0.5 rounded-md font-semibold text-slate-800">
                            {user.id}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleCopyId(user.id)}
                            className="p-1 rounded hover:bg-slate-200/70 text-slate-400 hover:text-slate-700"
                            title="Copy User ID"
                          >
                            {copiedId === user.id ? (
                              <Check className="w-3 h-3 text-emerald-600" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <div className="w-7 h-7 rounded-full bg-royal-100 text-royal-700 font-black flex items-center justify-center shrink-0">
                            {user.fullName.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div>{user.fullName}</div>
                            <span className="text-[10px] font-semibold text-slate-400">
                              Customer
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4 font-mono font-semibold text-slate-800">
                        <span className="inline-flex items-center gap-1">
                          <Phone className="w-3.5 h-3.5 text-royal-500" />
                          {user.mobileNumber}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-medium whitespace-nowrap">
                        {formatDateTime(user.createdAt)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setSelectedUserId(user.id)}
                          className="text-xs font-bold"
                        >
                          <Eye className="w-3.5 h-3.5 mr-1 text-royal-600" />
                          View Details
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* INDIVIDUAL USER DETAILS MODAL */}
      <Modal
        isOpen={Boolean(selectedUserId)}
        onClose={() => setSelectedUserId(null)}
        title="Registered User Details"
        maxWidth="lg"
      >
        {detailLoading || !userDetail ? (
          <div className="py-10 text-center text-xs text-slate-500">
            Loading user details...
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            <div className="flex items-center justify-between p-4 rounded-2xl bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl bg-royal-600 text-white font-black text-base flex items-center justify-center">
                  {userDetail.fullName.charAt(0).toUpperCase()}
                </div>
                <div>
                  <h4 className="text-sm font-black text-slate-900">{userDetail.fullName}</h4>
                  <div className="font-mono text-slate-600 font-semibold">
                    {userDetail.mobileNumber}
                  </div>
                </div>
              </div>
              <Badge variant="default" className="font-bold">
                Customer / Visitor
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-[10px] uppercase font-bold text-slate-400">User ID</div>
                <div className="font-mono font-bold text-slate-900 mt-1 break-all">
                  {userDetail.id}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-[10px] uppercase font-bold text-slate-400">Registered On</div>
                <div className="font-bold text-slate-900 mt-1">
                  {formatDateTime(userDetail.createdAt)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-[10px] uppercase font-bold text-slate-400">Last Visited / Seen</div>
                <div className="font-semibold text-slate-800 mt-1">
                  {formatDateTime(userDetail.lastSeenAt)}
                </div>
              </div>
              <div className="p-3 rounded-xl border border-slate-200 bg-white">
                <div className="text-[10px] uppercase font-bold text-slate-400">Last Updated</div>
                <div className="font-semibold text-slate-800 mt-1">
                  {formatDateTime(userDetail.updatedAt)}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase font-bold text-rose-600">
                    Blood Requests Raised
                  </div>
                  <div className="text-xl font-black text-rose-700">
                    {userDetail._count?.bloodRequests ?? userDetail.bloodRequests?.length ?? 0}
                  </div>
                </div>
                <Droplets className="w-5 h-5 text-rose-500" />
              </div>
              <div className="p-3 rounded-xl bg-royal-50 border border-royal-200 flex items-center justify-between">
                <div>
                  <div className="text-[10px] uppercase font-bold text-royal-600">
                    Alerts Received
                  </div>
                  <div className="text-xl font-black text-royal-700">
                    {userDetail._count?.notifications ?? userDetail.notifications?.length ?? 0}
                  </div>
                </div>
                <Bell className="w-5 h-5 text-royal-500" />
              </div>
            </div>

            {userDetail.bloodRequests && userDetail.bloodRequests.length > 0 && (
              <div className="space-y-2 pt-2 border-t border-slate-100">
                <h5 className="font-bold text-slate-700">Emergency Blood Requests Submitted</h5>
                <div className="space-y-2 max-h-48 overflow-y-auto">
                  {userDetail.bloodRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {req.bloodGroup} ({req.unitsRequired} units) — {req.patientName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          #{req.requestCode} • {req.hospitalLocation} • {formatDateTime(req.createdAt)}
                        </div>
                      </div>
                      <Badge
                        variant={
                          req.status === 'ACTIVE'
                            ? 'danger'
                            : req.status === 'FULFILLED'
                            ? 'success'
                            : 'default'
                        }
                      >
                        {req.status}
                      </Badge>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2 border-t border-slate-100">
              <Button type="button" variant="outline" onClick={() => setSelectedUserId(null)}>
                Close
              </Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
