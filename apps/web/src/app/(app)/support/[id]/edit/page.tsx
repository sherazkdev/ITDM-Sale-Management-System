import { ComplaintEditScreen } from "@/components/support/ComplaintForm";

export default async function EditComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ComplaintEditScreen id={id} />;
}
