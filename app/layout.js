import './globals.css';
import { AnonAuthProvider } from '../components/AnonAuthProvider';

export const metadata = {
  title: 'LetGo',
  description: 'Take a photo. Someone nearby takes it.'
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
