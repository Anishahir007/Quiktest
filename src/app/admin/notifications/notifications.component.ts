import { Component, OnInit, OnDestroy, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterModule } from '@angular/router';
import { CrmNotificationService, CrmNotification } from '../../services/crm-notification.service';
import { AuthService } from '../../services/auth.service';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-notifications',
  standalone: true,
  imports: [CommonModule, RouterModule],
  templateUrl: './notifications.component.html',
  styleUrls: ['./notifications.component.css']
})
export class NotificationsComponent implements OnInit, OnDestroy {
  allNotifications = signal<CrmNotification[]>([]);
  filteredNotifications = signal<CrmNotification[]>([]);
  loading = signal(true);
  filterType = signal<'all' | 'unread' | 'read'>('all');

  // Pagination
  page = signal(0);
  readonly PAGE_SIZE = 10;

  private subscriptions: Subscription[] = [];

  constructor(
    private crmNotifService: CrmNotificationService,
    private router: Router,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadNotifications();
  }

  ngOnDestroy(): void {
    this.subscriptions.forEach(sub => sub.unsubscribe());
  }

  async loadNotifications(): Promise<void> {
    this.loading.set(true);
    try {
      const notifications = await this.crmNotifService.getAllNotifications();
      this.allNotifications.set(notifications);
      this.applyFilter();
      this.page.set(0);
    } catch (error) {
      console.error('Error loading notifications:', error);
    } finally {
      this.loading.set(false);
    }
  }

  applyFilter(): void {
    this.filteredNotifications.set(this.allNotifications());
  }

  setFilter(type: 'all' | 'unread' | 'read'): void {
    this.filterType.set(type);
    this.applyFilter();
    this.page.set(0);
  }

  // ── Pagination helpers ──────────────────────────────────────────────────────
  pagedNotifications(): CrmNotification[] {
    const start = this.page() * this.PAGE_SIZE;
    return this.filteredNotifications().slice(start, start + this.PAGE_SIZE);
  }

  totalPages(): number {
    return Math.max(1, Math.ceil(this.filteredNotifications().length / this.PAGE_SIZE));
  }

  prevPage(): void {
    if (this.page() > 0) this.page.set(this.page() - 1);
  }

  nextPage(): void {
    if (this.page() < this.totalPages() - 1) this.page.set(this.page() + 1);
  }

  // ── Actions — update local state, NO extra Firestore fetch ─────────────────
  async onNotificationClick(notification: CrmNotification): Promise<void> {
    if (!notification.isRead) {
      await this.crmNotifService.markAsRead(notification.id);
      // Remove from local list — no re-fetch needed
      this._removeById(notification.id);
    }
    this.router.navigate(['/admin/crm/leads', notification.leadId, 'view']);
  }

  async markAsRead(notificationId: string, event: Event): Promise<void> {
    event.stopPropagation();
    await this.crmNotifService.markAsRead(notificationId);
    // Remove from local list — no re-fetch needed
    this._removeById(notificationId);
  }

  async markAllAsRead(): Promise<void> {
    await this.crmNotifService.markAllAsRead();
    // Clear local list — no re-fetch needed
    this.allNotifications.set([]);
    this.filteredNotifications.set([]);
    this.page.set(0);
  }

  private _removeById(id: string): void {
    this.allNotifications.set(this.allNotifications().filter(n => n.id !== id));
    this.filteredNotifications.set(this.filteredNotifications().filter(n => n.id !== id));
    // If current page becomes empty after removal, go to previous page
    if (this.page() > 0 && this.page() >= this.totalPages()) {
      this.page.set(this.totalPages() - 1);
    }
  }

  getNotificationIcon(type: string): string {
    switch (type) {
      case 'meeting':
        return '📅';
      case 'follow-up':
        return '📞';
      case 'reminder':
        return '⏰';
      default:
        return '🔔';
    }
  }

  getNotificationColor(type: string): string {
    switch (type) {
      case 'meeting':
        return '#3b82f6';
      case 'follow-up':
        return '#10b981';
      case 'reminder':
        return '#f59e0b';
      default:
        return '#6b7280';
    }
  }

  formatDate(date: string, time: string): string {
    try {
      const dateObj = new Date(`${date}T${time}`);
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const notificationDate = new Date(dateObj);
      notificationDate.setHours(0, 0, 0, 0);
      
      const diffTime = notificationDate.getTime() - today.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      
      if (diffDays === 0) {
        return `Today @ ${time}`;
      } else if (diffDays === 1) {
        return `Tomorrow @ ${time}`;
      } else if (diffDays === -1) {
        return `Yesterday @ ${time}`;
      } else if (diffDays > 0 && diffDays <= 7) {
        return `In ${diffDays} days @ ${time}`;
      } else {
        return `${date} @ ${time}`;
      }
    } catch (e) {
      return `${date} @ ${time}`;
    }
  }

  unreadCount(): number {
    return this.allNotifications().filter(n => !n.isRead).length;
  }

  readCount(): number {
    return this.allNotifications().filter(n => n.isRead).length;
  }
}
