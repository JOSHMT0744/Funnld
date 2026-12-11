"use client";

import { useActionState } from "react";
import { login, type FormState } from "../actions";
import { button, input, small } from "../ui";

/** `next` is the pipeline page to go back to once signed in. */
export default function LoginForm({ next = "" }: { next?: string }) {
  const [state, action, pending] = useActionState(login, {} as FormState);
  return (
    <form action={action} className="flex flex-col gap-[calc(var(--grid)*0.5)]">
      {next && <input type="hidden" name="next" value={next} />}
      <label className={`${small} text-black/70`} htmlFor="passphrase">
        Passphrase
      </label>
      <input
        id="passphrase"
        name="passphrase"
        type="password"
        autoComplete="current-password"
        autoFocus
        required
        className={input}
      />
      <div className="mt-[calc(var(--grid)*0.5)] flex items-center gap-[var(--grid)]">
        <button type="submit" disabled={pending} className={button}>
          {pending ? "Checking…" : "Sign in"}
        </button>
        {state.error && (
          <p role="alert" className={`${small} text-[#282828]`}>
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}
