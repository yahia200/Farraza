'use client';

import { MessageSquareIcon } from 'lucide-react';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem } from '@/components/ui/sidebar';

const SUBJECT = 'Farraza feedback';

/** Opens the person's mail app with an email to Farraza. Nothing is stored. */
export function NavFeedback({ email }: { email: string }) {
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          render={<a href={`mailto:${email}?subject=${encodeURIComponent(SUBJECT)}`} />}
          tooltip="Send feedback"
        >
          <MessageSquareIcon />
          <span>Send feedback</span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
