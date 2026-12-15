import { Timestamp } from 'firebase/firestore';

export type UserRole = 'admin' | 'member';
export type PaymentMode = 'cash' | 'online';
export type ContributionStatus = 'paid' | 'pending';
export type ExpenseCategory = 'पूजा' | 'भंडारा' | 'टेंट/लाइट' | 'निर्माण' | 'अन्य';
export type DonationType = 'money' | 'item';
export type NoticeCategory = 'event' | 'notice' | 'urgent';

export interface Member {
  id: string;
  name: string;
  village: string;
  role: UserRole;
  isActive: boolean;
  joinedDate: string; // DD/MM/YYYY
  photoUrl?: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface MemberPrivateContact {
  mobile: string;
  mobileHash: string;
  ownerUid?: string;
  updatedAt?: Timestamp;
}

export interface Contribution {
  id: string;
  memberId: string;
  memberName: string;
  village: string;
  monthKey: string; // YYYY-MM
  amount: number;
  status: ContributionStatus;
  paymentMode: PaymentMode | 'none';
  paymentDate: string; // DD/MM/YYYY or ''
  receiverName: string;
  notes?: string;
  updatedBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Donation {
  id: string;
  donationType: DonationType;
  donorName: string;
  village: string;
  amount: number;
  paymentMode: PaymentMode | 'item';
  purpose: string;
  itemName: string;
  itemQuantity: string;
  date: string; // DD/MM/YYYY
  monthKey: string; // YYYY-MM
  photoUrl?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amount: number;
  paymentMode: PaymentMode;
  date: string; // DD/MM/YYYY
  monthKey: string; // YYYY-MM
  notes?: string;
  billPhotoUrl?: string;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface Notice {
  id: string;
  title: string;
  message: string;
  eventDate: string;
  category: NoticeCategory;
  isPinned: boolean;
  createdBy: string;
  createdAt?: Timestamp;
  updatedAt?: Timestamp;
}

export interface AppConfig {
  mandalName: string;
  upiId: string;
  upiRecipient: string;
  upiRecipientHindi: string;
  monthlyFeeAmount: number;
  dueDayOfMonth: number;
  heroBannerUrl: string;
  updatedAt?: Timestamp;
}

export interface BannerPrefill {
  donorName: string;
  village: string;
  donationType: DonationType;
  amount: string;
  itemName: string;
  itemQuantity: string;
  purpose: string;
  date: string;
  photoUrl?: string;
}

export interface ReportAutomationSettings {
  autoSendEnabled: boolean;
  deliveryChannel: 'whatsapp' | 'email' | 'both';
  whatsappRecipients: string[];
  emailRecipients: string[];
  lastAutoSentMonthKey: string;
  updatedAt?: Timestamp;
}

export type ActiveTab =
  | 'dashboard'
  | 'contributions'
  | 'donations'
  | 'expenses'
  | 'banner'
  | 'statements'
  | 'members';
