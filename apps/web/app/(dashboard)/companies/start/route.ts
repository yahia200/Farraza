import { redirect, unstable_rethrow } from 'next/navigation';
import { isSignedIn } from '@/lib/dal';

/**
 * The link in the email to someone let in from the waiting list (`LetInService` in apps/api). Opens the
 * page for creating a company, after sign-in if needed. A step of its own, because a signed-out visitor
 * to /companies/new is sent to plain /sign-in, by the page or by the layout beside it, whichever is
 * first. Someone who was added to a company meanwhile would then end on its dashboard.
 */
export async function GET() {
  let signedIn: boolean;
  try {
    signedIn = await isSignedIn();
  } catch (error) {
    unstable_rethrow(error); // the build stops here at the cookie: this route has no static answer
    // The API can't be reached. The page has an error screen for that, with "Try again".
    console.error('Could not check the session for /companies/start', error);
    signedIn = true;
  }
  redirect(signedIn ? '/companies/new' : '/sign-in?next=new-company');
}
