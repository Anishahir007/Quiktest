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
  
  private subscriptions: Subscription[] = [];

  constructor(
    private crmNotifService: CrmNotificationService,
    private router: Router,
    private authService: AuthService
  ) {}

  async ngOnInit(): Promise<void> {
    await this.loadNotifications();
    
    // Cleanup old read notifications on load
    await this.crmNotifService.cleanupOldReadNotifications();
    
    // Set up interval to cleanup old notifications every hour
    setInterval(() => {
      this.crmNotifService.cleanupOldReadNotifications();
    }, 60 * 60 * 1000);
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
    } catch (error) {
      console.error('Error loading notifications:', error);
    } finally {
      this.loading.set(false);
    }
  }

  applyFilter(): void {
    const filter = this.filterType();
    const all = this.allNotifications();
    
    if (filter === 'unread') {
      this.filteredNotifications.set(all.filter(n => !n.isRead));
    } else if (filter === 'read') {
      this.filteredNotifications.set(all.filter(n => n.isRead));
    } else {
      this.filteredNotifications.set(all);
    }
  }

  setFilter(type: 'all' | 'unread' | 'read'): void {
    this.filterType.set(type);
    this.applyFilter();
  }

  async onNotificationClick(notification: CrmNotification): Promise<void> {
    if (!notification.isRead) {
      await this.crmNotifService.markAsRead(notification.id);
      // Reload to update the list
      await this.loadNotifications();
    }
    this.router.navigate(['/admin/crm/leads', notification.leadId, 'view']);
  }

  async markAsRead(notificationId: string, event: Event): Promise<void> {
    event.stopPropagation();
    await this.crmNotifService.markAsRead(notificationId);
    await this.loadNotifications();
  }

  async markAllAsRead(): Promise<void> {
    await this.crmNotifService.markAllAsRead();
    await this.loadNotifications();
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
