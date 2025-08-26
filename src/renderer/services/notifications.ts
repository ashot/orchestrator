export class NotificationService {
  private static instance: NotificationService;
  private permission: NotificationPermission = 'default';

  private constructor() {
    this.requestPermission();
  }

  static getInstance(): NotificationService {
    if (!NotificationService.instance) {
      NotificationService.instance = new NotificationService();
    }
    return NotificationService.instance;
  }

  async requestPermission(): Promise<void> {
    if ('Notification' in window && Notification.permission === 'default') {
      this.permission = await Notification.requestPermission();
    } else if ('Notification' in window) {
      this.permission = Notification.permission;
    }
  }

  showNotification(title: string, options?: NotificationOptions): void {
    if (!('Notification' in window)) {
      console.log('This browser does not support desktop notification');
      return;
    }

    if (this.permission === 'granted') {
      const notification = new Notification(title, {
        icon: '/icon.png',
        badge: '/badge.png',
        ...options
      });

      notification.onclick = () => {
        window.focus();
        notification.close();
      };

      setTimeout(() => notification.close(), 5000);
    } else if (this.permission === 'default') {
      this.requestPermission().then(() => {
        if (this.permission === 'granted') {
          this.showNotification(title, options);
        }
      });
    }
  }

  showSessionUpdate(sessionName: string): void {
    this.showNotification('Claude Code Session Updated', {
      body: `Session "${sessionName}" has new activity`,
      tag: 'session-update',
      requireInteraction: false
    });
  }

  showNewMessage(sessionName: string, message: string): void {
    this.showNotification('New Message', {
      body: `${sessionName}: ${message.substring(0, 100)}...`,
      tag: 'new-message',
      requireInteraction: true
    });
  }
}

export const notificationService = NotificationService.getInstance();