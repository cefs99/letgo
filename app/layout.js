import './globals.css';

export const metadata = {
  title: 'LetGo',
  description: 'Take a photo. Someone nearby takes it.'
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
