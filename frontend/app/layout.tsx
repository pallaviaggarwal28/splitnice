import './ui/global.css';
import { inter } from '@/app/ui/fonts';
import { NotificationProvider } from '@/app/ui/notifications/notification-context';
import { Toast } from '@/app/ui/notifications/toast';
import { RedirectOverlay } from '@/app/ui/notifications/redirect-overlay';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased`}>
        <NotificationProvider>
          <RedirectOverlay />
          <Toast />
          {children}
        </NotificationProvider>
      </body>
    </html>
  );
}
