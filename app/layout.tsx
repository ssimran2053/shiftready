// Ticket L1.3 (F007, N041). Root layout: every screen gets the training-only footer.
import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { TrainingFooter } from '@/components/shared/TrainingFooter';
import './globals.css';

export const metadata: Metadata = {
  title: 'ShiftReady (training prototype)',
  description: 'Training simulator and workforce early warning prototype. All patients and incidents are synthetic.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        {children}
        <TrainingFooter />
      </body>
    </html>
  );
}
