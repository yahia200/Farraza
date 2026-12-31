import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { PublicJob } from "@/lib/public-jobs";

/** The top of a Job's card on its public page: the Company, then the Job. */
export function JobCardHeader({
  company,
  title,
  description,
}: {
  company: PublicJob["company"];
  title: string;
  description?: string | null;
}) {
  return (
    <CardHeader>
      {/* The company row is the public company page's header, so the two pages read as one site. */}
      <div className="flex items-center gap-2">
        <Avatar>
          {company.logoUrl ? <AvatarImage src={company.logoUrl} alt="" /> : null}
          <AvatarFallback>{company.name.slice(0, 2).toUpperCase()}</AvatarFallback>
        </Avatar>
        <span className="font-heading text-lg font-medium">{company.name}</span>
      </div>
      <CardTitle>{title}</CardTitle>
      {description && (
        <CardDescription className="whitespace-pre-line">{description}</CardDescription>
      )}
    </CardHeader>
  );
}
