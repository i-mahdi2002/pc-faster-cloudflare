import { useState, type FormEvent } from "react";
import { CheckCircle2, KeyRound, LoaderCircle, LockKeyhole, ShieldCheck } from "lucide-react";
import { apiRequest } from "@/lib/api/client";

export function PasswordChangeForm({ variant = "storefront" }: { variant?: "storefront" | "admin" }) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const isAdmin = variant === "admin";

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");
    setMessage("");
    if (newPassword.length < 12) { setError("رمز جدید باید حداقل ۱۲ کاراکتر باشد."); return; }
    if (newPassword !== confirmation) { setError("تکرار رمز جدید با مقدار واردشده یکسان نیست."); return; }
    setBusy(true);
    try {
      const result = await apiRequest<{ message: string }>("/account/password", {
        method: "POST",
        body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmation("");
      setMessage(result.message || "رمز عبور با موفقیت تغییر کرد.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "تغییر رمز عبور ناموفق بود.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={isAdmin ? "admin-card space-y-4" : "mt-6 rounded-2xl border border-paperline bg-paper p-4 sm:p-5"}>
      <div className="flex items-start gap-3">
        <span className={isAdmin ? "quick-icon violet" : "grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-accent/10 text-accent"}>
          <LockKeyhole size={19}/>
        </span>
        <div>
          <h3 className="font-black">تغییر رمز عبور</h3>
          <p className="mt-1 text-xs leading-6 text-ink2">برای حفظ امنیت حساب، رمز فعلی را وارد کنید. رمز جدید حداقل ۱۲ کاراکتر باشد؛ استفاده از ۱۶ کاراکتر یا بیشتر پیشنهاد می‌شود.</p>
        </div>
      </div>
      <form onSubmit={submit} className={isAdmin ? "grid gap-3 sm:grid-cols-2" : "grid gap-3 sm:grid-cols-2"}>
        <label className="block text-sm font-bold sm:col-span-2">رمز عبور فعلی
          <input required type="password" autoComplete="current-password" minLength={1} maxLength={200} value={currentPassword} onChange={event => setCurrentPassword(event.target.value)} className="admin-field mt-2 w-full" dir="ltr"/>
        </label>
        <label className="block text-sm font-bold">رمز عبور جدید
          <input required type="password" autoComplete="new-password" minLength={12} maxLength={200} value={newPassword} onChange={event => setNewPassword(event.target.value)} className="admin-field mt-2 w-full" dir="ltr"/>
        </label>
        <label className="block text-sm font-bold">تکرار رمز عبور جدید
          <input required type="password" autoComplete="new-password" minLength={12} maxLength={200} value={confirmation} onChange={event => setConfirmation(event.target.value)} className="admin-field mt-2 w-full" dir="ltr"/>
        </label>
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700 sm:col-span-2">{error}</p>}
        {message && <p role="status" className="flex items-start gap-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 sm:col-span-2"><CheckCircle2 size={17} className="mt-0.5 shrink-0"/>{message}</p>}
        <div className="sm:col-span-2">
          <button type="submit" disabled={busy || !currentPassword || !newPassword || !confirmation} className={isAdmin ? "admin-btn primary" : "commerce-cta inline-flex h-11 items-center justify-center gap-2 rounded-xl px-5 font-bold text-white disabled:opacity-60"}>
            {busy ? <LoaderCircle size={16} className="animate-spin"/> : <KeyRound size={16}/>} ذخیره رمز جدید
          </button>
        </div>
      </form>
      <p className="flex items-start gap-2 text-xs leading-6 text-ink2"><ShieldCheck size={15} className="mt-0.5 shrink-0"/> رمز به‌صورت هش امن ذخیره می‌شود و پس از تغییر، نشست‌های دیگر این حساب از اعتبار خارج می‌شوند؛ نشست فعلی فعال می‌ماند.</p>
    </section>
  );
}
