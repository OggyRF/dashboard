import { redirect } from "next/navigation";
import { previewPin } from "@/lib/preview-pin";
import { PinForm } from "./pin-form";

export default function PreviewLockPage() {
  if (!previewPin()) redirect("/login");
  return (
    <main className="flex min-h-screen items-center justify-center bg-black p-6 text-white">
      <div className="w-full max-w-xs text-center">
        <p className="text-xs font-bold tracking-widest text-brand uppercase">Preview site</p>
        <h1 className="mt-2 text-3xl font-extrabold">Enter PIN</h1>
        <PinForm />
      </div>
    </main>
  );
}
