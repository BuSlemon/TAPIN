/* TAPIN Service Worker（阶段 5）。
 * 只处理系统通知点击与关闭回传；不缓存页面、不注册任何定时任务。
 * 浏览器无法在页面关闭后继续分钟级调度，SW 不承担后台定时职责。
 */

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

function notificationMessage(event, type) {
  const data = event.notification.data || {};
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const client = list.find((item) => item.url.indexOf(self.location.origin) === 0);
      if (client) {
        client.postMessage({
          type,
          action: event.action || '',
          id: data.id || '',
          url: data.url || ''
        });
        if (client.focus) return client.focus();
        return null;
      }
      if (type === 'tapin-notification-click') {
        const target = new URL(data.url || './#/notifications', self.location.href).href;
        return self.clients.openWindow(target);
      }
      return null;
    })
  );
}

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  notificationMessage(event, 'tapin-notification-click');
});

self.addEventListener('notificationclose', (event) => {
  notificationMessage(event, 'tapin-notification-close');
});
