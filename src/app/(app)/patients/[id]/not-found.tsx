import Link from "next/link";
import { UserX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/states";

export default function PatientNotFound() {
  return (
    <Card>
      <EmptyState
        icon={UserX}
        title="Patient not found"
        description="This record may have been removed or the link is incorrect."
        action={<Button asChild><Link href="/patients">Back to patients</Link></Button>}
      />
    </Card>
  );
}
