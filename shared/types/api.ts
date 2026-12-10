export type UserRole = 'USER' | 'OWNER' | 'ADMIN';

export type UserStatus = 'ACTIVE' | 'PENDING_APPROVAL' | 'REJECTED' | 'SUSPENDED';

export type VenueStatus = 'PENDING' | 'ACTIVE' | 'PAUSED' | 'REJECTED';

export type CourtStatus = 'ACTIVE' | 'LOCKED' | 'MAINTENANCE';

export type CourtSurfaceType = 'INDOOR_AC' | 'OUTDOOR_COVERED' | 'OUTDOOR_OPEN_AIR';

export type BookingStatus =
  'PENDING' | 'APPROVED' | 'DENIED' | 'CANCELLED' | 'EXPIRED' | 'COMPLETED' | 'NO_SHOW';

export type PaymentStatus = 'UNPAID' | 'REQUESTED' | 'SUBMITTED' | 'PAID_OFFLINE';

export type CancelRequestStatus = 'REQUESTED' | 'APPROVED' | 'DECLINED';

export type DenialReasonCode = 'FRAUD_SUSPECTED' | 'EMERGENCY_MAINTENANCE' | 'OTHER';

export interface ErrorEnvelope {
  error: {
    code: string;
    message: string;
    fieldErrors?: Record<string, string[]>;
  };
}

export interface AuthUser {
  id: number;
  email: string;
  fullName: string;
  phone: string;
  city: string;
  role: UserRole;
  status: UserStatus;
}

export interface MeResponse {
  user: AuthUser | null;
}

export interface VenueSummary {
  id: number;
  slug: string;
  name: string;
  address: string;
  city: string;
  status: VenueStatus;
  openHour: number;
  closeHour: number;
  paymentInstructions: string;
  courtCount: number;
  minRatePhp: number | null;
  maxRatePhp: number | null;
}

export interface CourtItem {
  id: number;
  code: string;
  name: string;
  surfaceType: CourtSurfaceType;
  hourlyRatePhp: number;
  status: CourtStatus;
}

export interface VenueDetail {
  id: number;
  slug: string;
  name: string;
  address: string;
  city: string;
  status: VenueStatus;
  openHour: number;
  closeHour: number;
  paymentInstructions: string;
  courts: CourtItem[];
}

export interface CourtAvailabilityApiResponse {
  court: {
    id: number;
    venueId: number;
    code: string;
    name: string;
    surfaceType: CourtSurfaceType;
    hourlyRatePhp: number;
    status: CourtStatus;
    openHour: number;
    closeHour: number;
  };
  occupiedSlots: Array<{
    slotStart: string;
    status: string;
  }>;
  blocks: Array<{
    blockStart: string;
    blockEnd: string;
    blockType: 'LOCKED' | 'MAINTENANCE';
    reason?: string | null;
  }>;
}

export interface CustomerBooking {
  id: number;
  venueId: number;
  venueName: string;
  venueAddress: string;
  paymentInstructions: string;
  courtId: number;
  courtCode: string;
  courtName: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  denialReasonCode: DenialReasonCode | null;
  note: string | null;
  totalPhp: number;
  createdAt: string;
  expiresAt: string | null;
  paymentRefLast5?: string | null;
  hasPaymentProof?: 'Y' | 'N';
  cancelRequestStatus?: CancelRequestStatus | null;
  refundRefLast5?: string | null;
  refundProofImage?: string | null;
  slotStartsUtc: string[];
}

export interface NotificationItem {
  id: number;
  bookingId: number | null;
  type: string;
  title: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export interface DailyBookingPoint {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface NextCheckInInfo {
  bookingId: number;
  venueName: string;
  courtCode: string;
  playerName: string;
  source: 'USER_REQUEST' | 'WALK_IN';
  slotStartUtc: string;
}

export interface OwnerVenueItem {
  id: number;
  name: string;
  address: string;
  status: VenueStatus;
  openHour: number;
  closeHour: number;
  paymentInstructions: string;
  courts: CourtItem[];
}

export interface OwnerDashboardResponse {
  todayBookedRevenuePhp: number;
  todayBookedHours: number;
  todayAvailableHours: number;
  pendingCount: number;
  nextCheckIn: NextCheckInInfo | null;
  dailyBookings: DailyBookingPoint[];
  venues: OwnerVenueItem[];
}

export interface OwnerBookingItem {
  id: number;
  venueId: number;
  venueName: string;
  courtId: number;
  courtCode: string;
  source: 'USER_REQUEST' | 'WALK_IN';
  playerName: string;
  playerPhone: string;
  status: BookingStatus;
  paymentStatus: PaymentStatus;
  denialReasonCode: DenialReasonCode | null;
  note: string | null;
  totalPhp: number;
  createdAt: string;
  paymentRefLast5?: string | null;
  paymentProofImage?: string | null;
  cancelRequestStatus?: CancelRequestStatus | null;
  cancelRequestReason?: string | null;
  refundRefLast5?: string | null;
  refundProofImage?: string | null;
  slotStartsUtc: string[];
}

export interface OwnerScheduleCourt {
  courtId: number;
  venueId: number;
  venueName: string;
  courtCode: string;
  courtName: string;
  courtStatus: CourtStatus;
  hourlyRatePhp: number;
  slots: Array<{
    bookingId: number;
    slotStartUtc: string;
    status: BookingStatus;
    source: 'USER_REQUEST' | 'WALK_IN';
    playerName: string;
    playerPhone: string;
  }>;
  blocks: Array<{
    id: number;
    blockStart: string;
    blockEnd: string;
    blockType: 'LOCKED' | 'MAINTENANCE';
    reason?: string | null;
  }>;
}

export interface AffectedBookingSummary {
  bookingId: number;
  playerName: string;
  slotStartUtc: string;
}

export interface AdminDashboardResponse {
  todayBookedRevenuePhp: number;
  todayBookedHours: number;
  todayAvailableHours: number;
  activeVenuesCount: number;
  pendingVenuesCount: number;
  pendingOwnersCount: number;
  dailyBookings: DailyBookingPoint[];
}

export interface AdminVenueRow {
  id: number;
  name: string;
  address: string;
  status: VenueStatus;
  ownerId: number;
  ownerName: string;
  ownerEmail: string;
  courtCount: number;
  createdAt: string;
}

export interface AdminOwnerRow {
  userId: number;
  fullName: string;
  email: string;
  phone: string;
  status: UserStatus;
  businessName: string;
  venueAddress: string;
  contactNumber: string;
  declaredCourtCount: number;
  createdAt: string;
}

export interface AdminUserRow {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
}

export interface AdminVenueDrilldownResponse {
  venueName: string;
  dashboard: OwnerDashboardResponse;
  schedule: OwnerScheduleCourt[];
  bookings: OwnerBookingItem[];
}
