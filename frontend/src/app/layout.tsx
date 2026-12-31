import type { Metadata } from 'next';
import './globals.css';
import './slds-replica.css';

export const metadata: Metadata = {
  title: 'SNS Square — Digital Clients Nurturing Agent',
  description: 'Next.js + Express + MongoDB Atlas + SNS Workbench + Brevo Templates',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
