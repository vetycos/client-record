import Link from "next/link";
export default function NotFound() {
  return (
    <div className="card mx-auto mt-10 max-w-lg p-8 text-center">
      <h1 className="text-xl font-bold text-navy-800">Not found</h1>
      <p className="mt-2 text-sm text-slate-500">This record does not exist or was removed.</p>
      <Link href="/" className="btn-primary mt-4">Dashboard</Link>
    </div>
  );
}
