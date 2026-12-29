export type UserRole = 'executive' | 'volunteer' | 'attendee';

export type EventCategory =
  | 'Conference'
  | 'Workshop'
  | 'Seminar'
  | 'General Meeting'
  | 'Social'
  | 'Hackathon'
  | 'Orientation'
  | 'Other';

export type EventStatus = 'draft' | 'published' | 'completed';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  department?: string;
  createdAt: string;
}

export interface TranquiloEvent {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: EventCategory;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  venue: string;
  department: string;
  capacity: number;
  registeredCount: number;
  checkedInCount: number;
  coverColor: string;
  flyerUrl?: string;
  status: EventStatus;
  organizerId: string;
  organizerName: string;
  organizerEmail: string;
  volunteerEmails: string[];
  createdAt: string;
  updatedAt: string;
}

export interface Registration {
  id: string;
  eventId: string;
  eventSlug: string;
  eventTitle: string;
  eventDate: string;
  eventStartTime: string;
  eventVenue: string;
  attendeeName: string;
  attendeeEmail: string;
  contact: string;
  program: string;
  userId: string | null;
  ticketCode: string;
  checkedIn: boolean;
  checkedInAt: string | null;
  checkedInBy: string | null;
  emailStatus: 'sent' | 'preview' | 'failed';
  createdAt: string;
}

export interface SendTicketResponse {
  sent: boolean;
  provider?: 'resend' | 'smtp';
  previewMode?: boolean;
  message: string;
  qrDataUrl?: string;
}
