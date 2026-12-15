"use client";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
      <h1 className="text-xl font-bold text-navy-800">Something went wrong</h1>
      <p className="mt-2 text-sm text-slate-500">The page could not be loaded. No data was changed. {error.digest && <span className="block text-xs">Reference: {error.digest}</span>}</p>
      <button className="btn-primary mt-4" onClick={reset}>Try again</button>
    </div>
  );
}
