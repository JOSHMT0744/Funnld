import type { Metadata } from "next";
import { Suspense } from "react";
import Header from "../header";
import { heading, small } from "../ui";
import LoginForm from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage({ searchParams }: PageProps<"/pipeline/login">) {
  return (
    <>
      <Header />
      <div className="mx-auto mt-[calc(var(--grid)*2)] max-w-[calc(var(--grid)*14)]">
        <h1 className={heading}>Pipeline</h1>
        <p className={`${small} mb-[var(--grid)] text-black/55`}>Private.</p>
        {/* The form waits for ?next= (where to go after), which is only known per request. */}
        <Suspense fallback={<LoginForm />}>
          <WithNext searchParams={searchParams} />
        </Suspense>
      </div>
    </>
  );
}

async function WithNext({ searchParams }: { searchParams: PageProps<"/pipeline/login">["searchParams"] }) {
  const next = (await searchParams).next;
  return <LoginForm next={typeof next === "string" ? next : ""} />;
}
