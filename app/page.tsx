// Ticket L1.3. The site root has no screen of its own (SRS §7.1); send visitors to sign-in.
import { redirect } from 'next/navigation';

export default function RootPage() {
  redirect('/login');
}
