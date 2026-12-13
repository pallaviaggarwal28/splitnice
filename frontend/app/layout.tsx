import './ui/global.css';
import { inter } from '@/app/ui/fonts';
import { ActionNotificationProvider } from '@/app/ui/notifications/action-notification';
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
        <ActionNotificationProvider>
          <RedirectOverlay />
          <Toast />
          {children}
        </ActionNotificationProvider>
      </body>
    </html>
  );
}
