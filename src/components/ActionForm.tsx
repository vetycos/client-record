"use client";

import { useActionState, useEffect, useRef } from "react";
import { useFormStatus } from "react-dom";
import { useRouter } from "next/navigation";

type State = { ok?: boolean; error?: string; code?: string; message?: string; at?: number; data?: any } | null;

export function SubmitButton({ children, className = "btn-primary", pendingText = "Saving…", ...rest }: React.ButtonHTMLAttributes<HTMLButtonElement> & { pendingText?: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending || rest.disabled} className={className} {...rest}>
      {pending ? pendingText : children}
    </button>
  );
}

/**
 * A form bound to a server action that shows the action's error/success
 * message inline. resetOnSuccess clears inputs after a successful save.
 */
export default function ActionForm({
  action,
  children,
  className,
  resetOnSuccess = false,
  successMessage = true,
  onDone,
  confirm,
  id,
}: {
  action: (prev: State, fd: FormData) => Promise<State>;
  children: React.ReactNode | ((state: State) => React.ReactNode);
  className?: string;
  resetOnSuccess?: boolean;
  successMessage?: boolean;
  onDone?: (s: State) => void;
  confirm?: string;
  id?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  useEffect(() => {
    if (state?.ok) {
      if (resetOnSuccess) ref.current?.reset();
      onDone?.(state);
      router.refresh();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.at]);
  return (
    <form
      id={id}
      ref={ref}
      action={formAction}
      className={className}
      onSubmit={(e) => {
        if (confirm && !window.confirm(confirm)) e.preventDefault();
      }}
    >
      {state?.error && (
        <div role="alert" className="mb-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {state.error}
        </div>
      )}
      {state?.ok && successMessage && state.message && (
        <div role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
          {state.message}
        </div>
      )}
      {typeof children === "function" ? (children as any)(state) : children}
    </form>
  );
}
