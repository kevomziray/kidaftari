import type { Metadata } from "next";
import { RequestResetForm } from "@/components/auth/reset-forms";

export const metadata: Metadata = { title: "Forgot password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1>Reset your password</h1>
      <p>Enter the phone number on your account and we will text you a six-digit code.</p>
      <RequestResetForm />
    </>
  );
}
