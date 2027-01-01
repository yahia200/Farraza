'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ChevronsUpDownIcon, PlusIcon } from 'lucide-react';
import { COMPANY_CREATION_REFUSALS, ownsCompany } from '@repo/shared';
import type { MyCompany } from '@/lib/dal';
import { DisabledReason } from '@/components/disabled-reason';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuLinkItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarMenu, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@/components/ui/sidebar';
import { useActiveCompany } from './active-company';
import { initials } from './initials';

/**
 * Adapted from shadcn block sidebar-07 (team-switcher): switches between your companies.
 * It decides which company the sidebar shows: the one in the URL, else the
 * last one shown (pages like /dashboard/settings have no slug), else your
 * first. It reports that to ActiveCompanyProvider so NavMain links to it too.
 */
export function CompanySwitcher({ companies }: { companies: MyCompany[] }) {
  const { companySlug } = useParams<{ companySlug?: string }>();
  const { slug: rememberedSlug, setSlug } = useActiveCompany();
  const { isMobile } = useSidebar();

  const wanted = companySlug ?? rememberedSlug;
  const active = companies.find((company) => company.slug === wanted) ?? companies[0];
  const activeSlug = active?.slug ?? null;
  // Tells the sibling NavMain, which can't see the company list. An effect,
  // because a child may not set its parent's state while rendering.
  useEffect(() => setSlug(activeSlug), [activeSlug, setSlug]);

  if (!active) {
    return null;
  }

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <SidebarMenuButton
                size="lg"
                className="data-open:bg-sidebar-accent data-open:text-sidebar-accent-foreground"
              />
            }
          >
            <CompanyLogo company={active} />
            <div className="grid flex-1 text-left text-sm leading-tight">
              <span className="truncate font-medium">{active.name}</span>
              <span className="truncate text-xs capitalize">{active.role}</span>
            </div>
            <ChevronsUpDownIcon className="ml-auto" />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            className="w-fit min-w-56"
            align="start"
            side={isMobile ? 'bottom' : 'right'}
            sideOffset={4}
          >
            <DropdownMenuGroup>
              <DropdownMenuLabel className="text-xs text-muted-foreground">Companies</DropdownMenuLabel>
              {companies.map((company) => (
                <DropdownMenuLinkItem
                  key={company.id}
                  render={<Link href={`/dashboard/${company.slug}`} />}
                  className="gap-2 p-2"
                >
                  <CompanyLogo company={company} className="size-6" />
                  {company.name}
                </DropdownMenuLinkItem>
              ))}
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
            {/* As in sidebar-07's "Add team". */}
            {ownsCompany(companies) ? (
              <DisabledReason reason={COMPANY_CREATION_REFUSALS.already_owner} inMenu>
                {(describedBy) => (
                  <DropdownMenuItem disabled aria-describedby={describedBy} className={ADD_COMPANY_ITEM}>
                    <AddCompanyLabel />
                  </DropdownMenuItem>
                )}
              </DisabledReason>
            ) : (
              // No prefetch: it would ask the API whether they may create a company each time the menu opens.
              <DropdownMenuLinkItem
                render={<Link href="/companies/new" prefetch={false} />}
                className={ADD_COMPANY_ITEM}
              >
                <AddCompanyLabel />
              </DropdownMenuLinkItem>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}

const ADD_COMPANY_ITEM = 'gap-2 p-2 text-muted-foreground';

function AddCompanyLabel() {
  return (
    <>
      <PlusIcon className="size-4" />
      <span className="font-medium">Add company</span>
    </>
  );
}

function CompanyLogo({ company, className }: { company: MyCompany; className?: string }) {
  return (
    <Avatar className={className}>
      {company.logoUrl && <AvatarImage src={company.logoUrl} alt="" />}
      <AvatarFallback
        className="rounded-[inherit] bg-sidebar-primary text-xs text-sidebar-primary-foreground"
        style={company.brandColor ? { backgroundColor: company.brandColor, color: 'white' } : undefined}
      >
        {initials(company.name)}
      </AvatarFallback>
    </Avatar>
  );
}
