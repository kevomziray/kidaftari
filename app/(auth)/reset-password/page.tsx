import type { Metadata } from "next";
import { CompleteResetForm } from "@/components/auth/reset-forms";

export const metadata: Metadata = { title: "Enter reset code" };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string }>;
}) {
  const identifier = (await searchParams).identifier ?? "";
  return (
    <>
      <h1>Enter your code</h1>
      <p>Type the six-digit code from the SMS, then choose a new password.</p>
      <CompleteResetForm identifier={identifier} />
    </>
  );
}
