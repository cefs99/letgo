import './globals.css';
import { AnonAuthProvider } from '../components/AnonAuthProvider';

export const metadata = {
  title: 'LetGo — Give more. Waste less.',
  description: 'Give more. Waste less. Including your time. Take a photo. That\'s it. No forms. No typing.',
  manifest: '/manifest.json',
  appleWebApp: {
    capable: true,
    title: 'LetGo',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    apple: '/apple-touch-icon.png',
    icon: '/icons/icon-512.png',
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#0b0b0b',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <AnonAuthProvider>{children}</AnonAuthProvider>
      </body>
    </html>
  );
}
