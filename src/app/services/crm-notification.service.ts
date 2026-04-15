import { Injectable } from '@angular/core';
import { Firestore, collection, query, where, getDocs, addDoc, Timestamp, onSnapshot, orderBy, limit, updateDoc, doc, deleteDoc } from '@angular/fire/firestore';
import { AuthService } from './auth.service';
import { Observable, BehaviorSubject } from 'rxjs';

export interface CrmNotification {
  id: string;
  type: 'follow-up' | 'meeting' | 'reminder';
  title: string;
  message: string;
  leadId: string;
  leadName: string;
  date: string;
  time: string;
  isRead: boolean;
  createdAt: Timestamp | Date;
  userId?: string; // For user-specific notifications
  reminderId?: string; // For reminder notifications
}

@Injectable({
  providedIn: 'root'
})
export class CrmNotificationService {
  private notificationsSubject = new BehaviorSubject<CrmNotification[]>([]);
  public notifications$ = this.notificationsSubject.asObservable();

  private unreadCountSubject = new BehaviorSubject<number>(0);
  public unreadCount$ = this.unreadCountSubject.asObservable();

  private listenerUnsub: (() => void) | null = null;

  constructor(
    private firestore: Firestore,
    private authService: AuthService
  ) {}

  // Public method to initialize notifications (called from layout component)
  initialize(): void {
    this.loadNotifications();
  }

  // Call this on logout or service teardown
  destroy(): void {
    if (this.listenerUnsub) {
      this.listenerUnsub();
      this.listenerUnsub = null;
    }
  }

  async loadNotifications(): Promise<void> {
    try {
      const userId = await this.authService.getCurrentUserId();
      if (!userId) return;

      // Fetch role once before listener — avoids async calls inside every snapshot
      const userRole = await this.authService.getCurrentUserRole();

      const notificationsRef = collection(this.firestore, 'crm-notifications');
      const notifQuery = query(
        notificationsRef,
        where('isRead', '==', false),
        orderBy('createdAt', 'desc'),
        limit(20)
      );

      // Unsubscribe existing listener before creating a new one
      if (this.listenerUnsub) {
        this.listenerUnsub();
        this.listenerUnsub = null;
      }

      this.listenerUnsub = onSnapshot(notifQuery, (snapshot) => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);

        const notifications: CrmNotification[] = [];
        snapshot.forEach(doc => {
          const data = doc.data();
          const notif = {
            id: doc.id,
            ...data,
            createdAt: data['createdAt']?.toDate?.() || data['createdAt']
          } as CrmNotification;

          // Filter: non-admin users only see their notifications or unassigned ones
          if (userRole !== 'admin' && notif.userId && notif.userId !== userId) {
            return;
          }

          // Filter by scheduled date - only show notifications for today or past dates
          const notifDate = new Date(notif.date);
          notifDate.setHours(0, 0, 0, 0);

          if (notifDate <= today) {
            notifications.push(notif);
          }
        });

        notifications.sort((a, b) => {
          const dateCompare = new Date(b.date).getTime() - new Date(a.date).getTime();
          if (dateCompare !== 0) return dateCompare;
          return (b.time || '').localeCompare(a.time || '');
        });

        this.notificationsSubject.next(notifications);
        this.unreadCountSubject.next(notifications.length);
      }, (error) => {
        console.error('Error in notifications listener:', error);
      });
    } catch (error) {
      console.error('Error loading notifications:', error);
    }
  }

  async createNotification(notification: Omit<CrmNotification, 'id' | 'createdAt'>): Promise<void> {
    try {
      const notificationsRef = collection(this.firestore, 'crm-notifications');
      const notificationData = {
        ...notification,
        isRead: false,
        createdAt: Timestamp.now()
      };
      await addDoc(notificationsRef, notificationData);
      console.log('Notification created:', notificationData);
    } catch (error) {
      console.error('Error creating notification:', error);
    }
  }

  async markAsRead(notificationId: string): Promise<void> {
    try {
      const notificationRef = doc(this.firestore, 'crm-notifications', notificationId);
      await updateDoc(notificationRef, { isRead: true });
      // Listener queries isRead === false, so this notification will disappear from the list
      // and checkAndCreateNotificationsForToday won't create a duplicate (doc still exists).
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  }

  async markAllAsRead(): Promise<void> {
    try {
      const notifications = this.notificationsSubject.value;
      const updatePromises = notifications.map(n => this.markAsRead(n.id));
      await Promise.all(updatePromises);
    } catch (error) {
      console.error('Error marking all as read:', error);
    }
  }

  // Check for today's follow-ups, meetings, and reminders and create notifications
  async checkAndCreateNotificationsForToday(): Promise<void> {
    try {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const todayStr = today.toISOString().split('T')[0];

      // Check leads
      const leadsRef = collection(this.firestore, 'leads');
      const leadsSnapshot = await getDocs(query(leadsRef, limit(200)));

      for (const leadDoc of leadsSnapshot.docs) {
        const leadData = leadDoc.data();
        const leadId = leadDoc.id;

        // Check reminders
        const remindersRef = collection(this.firestore, `leads/${leadId}/reminders`);
        const remindersSnapshot = await getDocs(query(remindersRef, limit(50)));

        for (const reminderDoc of remindersSnapshot.docs) {
          const reminderData = reminderDoc.data();
          const dueDate = reminderData['dueDate'];
          
          if (dueDate) {
            const dueDateObj = dueDate.toDate ? dueDate.toDate() : new Date(dueDate);
            const dueDateStr = dueDateObj.toISOString().split('T')[0];
            
            if (dueDateStr === todayStr) {
              // Check if notification already exists
              const existingNotifs = await getDocs(
                query(
                  collection(this.firestore, 'crm-notifications'),
                  where('leadId', '==', leadId),
                  where('type', '==', 'reminder'),
                  where('reminderId', '==', reminderDoc.id),
                  where('date', '==', todayStr)
                )
              );

              if (existingNotifs.empty) {
                const userId = leadData['assignedTo'] || null;
                const reminderTime = dueDateObj.toTimeString().split(' ')[0].substring(0, 5); // HH:MM format
                await this.createNotification({
                  type: 'reminder',
                  title: `Reminder: ${reminderData['text'] || 'Reminder'}`,
                  message: `Reminder for ${leadData['name'] || 'Lead'}`,
                  leadId: leadId,
                  leadName: leadData['name'] || 'Unknown',
                  date: todayStr,
                  time: reminderTime,
                  isRead: false,
                  userId: userId,
                  reminderId: reminderDoc.id
                });
              }
            }
          }
        }

        // Check follow-ups
        const followUpsRef = collection(this.firestore, `leads/${leadId}/followUps`);
        const followUpsSnapshot = await getDocs(query(followUpsRef, limit(50)));

        for (const followUpDoc of followUpsSnapshot.docs) {
          const followUpData = followUpDoc.data();
          const followUpDate = followUpData['date'] || followUpData['dueDate']?.toDate?.()?.toISOString()?.split('T')[0];
          
          if (followUpDate === todayStr) {
            // Check if notification already exists
            const existingNotifs = await getDocs(
              query(
                collection(this.firestore, 'crm-notifications'),
                where('leadId', '==', leadId),
                where('type', '==', 'follow-up'),
                where('date', '==', todayStr)
              )
            );

            if (existingNotifs.empty) {
              const userId = leadData['assignedTo'] || null;
              await this.createNotification({
                type: 'follow-up',
                title: 'Follow-up Due Today',
                message: `Follow-up scheduled for ${leadData['name'] || 'Lead'}`,
                leadId: leadId,
                leadName: leadData['name'] || 'Unknown',
                date: todayStr,
                time: followUpData['time'] || '',
                isRead: false,
                userId: userId
              });
            }
          }
        }

        // Check meetings
        const meetingsRef = collection(this.firestore, `leads/${leadId}/meetings`);
        const meetingsSnapshot = await getDocs(query(meetingsRef, limit(50)));

        for (const meetingDoc of meetingsSnapshot.docs) {
          const meetingData = meetingDoc.data();
          const meetingDate = meetingData['date'];
          
          if (meetingDate === todayStr && meetingData['status'] === 'scheduled') {
            // Check if notification already exists
            const existingNotifs = await getDocs(
              query(
                collection(this.firestore, 'crm-notifications'),
                where('leadId', '==', leadId),
                where('type', '==', 'meeting'),
                where('date', '==', meetingDate)
              )
            );

            if (existingNotifs.empty) {
              const userId = leadData['assignedTo'] || null;
              await this.createNotification({
                type: 'meeting',
                title: 'Meeting Scheduled Today',
                message: `Meeting with ${leadData['name'] || 'Lead'} at ${meetingData['time'] || ''}`,
                leadId: leadId,
                leadName: leadData['name'] || 'Unknown',
                date: meetingDate,
                time: meetingData['time'] || '',
                isRead: false,
                userId: userId
              });
            }
          }
        }
      }
    } catch (error) {
      console.error('Error checking notifications:', error);
    }
  }

  // Get all unread notifications for View All page (read ones are deleted)
  async getAllNotifications(): Promise<CrmNotification[]> {
    try {
      const userId = await this.authService.getCurrentUserId();
      if (!userId) return [];

      const userRole = await this.authService.getCurrentUserRole();
      const notificationsRef = collection(this.firestore, 'crm-notifications');
      
      // Fetch only unread notifications (read ones are deleted automatically)
      const notifQuery = query(
        notificationsRef,
        where('isRead', '==', false),
        orderBy('createdAt', 'desc'),
        limit(20)
      );

      const snapshot = await getDocs(notifQuery);
      const notifications: CrmNotification[] = [];
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      
      snapshot.forEach(doc => {
        const data = doc.data();
        const notif = {
          id: doc.id,
          ...data,
          createdAt: data['createdAt']?.toDate?.() || data['createdAt']
        } as CrmNotification;
        
        // Filter: non-admin users only see their notifications or unassigned ones
        if (userRole !== 'admin' && notif.userId && notif.userId !== userId) {
          return; // Skip this notification
        }
        
        // Filter by scheduled date - only show notifications for today or past dates
        const notifDate = new Date(notif.date);
        notifDate.setHours(0, 0, 0, 0);
        
        if (notifDate <= today) {
          notifications.push(notif);
        }
      });
      
      // Sort by scheduled date (most recent first), then by time
      notifications.sort((a, b) => {
        const dateCompare = new Date(b.date).getTime() - new Date(a.date).getTime();
        if (dateCompare !== 0) return dateCompare;
        return (b.time || '').localeCompare(a.time || '');
      });
      
      return notifications;
    } catch (error) {
      console.error('Error loading all notifications:', error);
      return [];
    }
  }

  // Delete read notifications older than 7 days
  async cleanupOldReadNotifications(): Promise<void> {
    try {
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
      const sevenDaysAgoTimestamp = Timestamp.fromDate(sevenDaysAgo);
      
      const notificationsRef = collection(this.firestore, 'crm-notifications');
      const queryRef = query(
        notificationsRef,
        where('isRead', '==', true),
        orderBy('createdAt', 'asc')
      );
      
      const snapshot = await getDocs(queryRef);
      const deletePromises: Promise<void>[] = [];
      
      snapshot.forEach(docSnap => {
        const data = docSnap.data();
        const createdAt = data['createdAt'];
        let createdAtDate: Date;
        
        if (createdAt?.toDate) {
          createdAtDate = createdAt.toDate();
        } else if (createdAt instanceof Timestamp) {
          createdAtDate = createdAt.toDate();
        } else if (createdAt instanceof Date) {
          createdAtDate = createdAt;
        } else {
          return; // Skip if we can't parse the date
        }
        
        if (createdAtDate < sevenDaysAgo) {
          const docRef = doc(this.firestore, 'crm-notifications', docSnap.id);
          deletePromises.push(
            deleteDoc(docRef).then(() => {
              console.log('Deleted old notification:', docSnap.id);
            }).catch(err => {
              console.error('Error deleting notification:', err);
            })
          );
        }
      });
      
      if (deletePromises.length > 0) {
        await Promise.all(deletePromises);
        // Real-time listener handles updates automatically — no need to reload
      }
    } catch (error) {
      console.error('Error cleaning up old notifications:', error);
    }
  }
}

