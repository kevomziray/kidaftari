import type { Metadata } from "next";
import Link from "next/link";
import { SignInForm } from "@/components/auth/auth-forms";
import { FlashMessage } from "@/components/flash-message";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string }>;
}) {
  const reset = Boolean((await searchParams).reset);
  return (
    <>
      <h1>Welcome back</h1>
      <p>Sign in to your KREDOO credit notebook.</p>
      {reset ? (
        <FlashMessage message="Password updated. Sign in with your new password." tone="success" />
      ) : null}
      <SignInForm />
      <p className="auth-switch">
        <Link href="/forgot-password">Forgot your password?</Link>
      </p>
    </>
  );
}
