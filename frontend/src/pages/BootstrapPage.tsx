import { useState, type FormEvent } from "react";
import { ShieldCheck, KeyRound, LoaderCircle, CheckCircle2 } from "lucide-react";
import { Container } from "@/components/ui/primitives";
import { Link } from "@/lib/router";

// The setup page and bootstrap API share the storefront origin so the
// Cloudflare Access session cookie is always sent with the form submission.
const OWNER_EMAIL = "mmqb2002@gmail.com";

type ApiPayload = {
  success?: boolean;
  message?: string;
  user?: { id: number; name: string; email: string; role: string };
};

export function BootstrapPage() {
  const [name, setName] = useState("مدیر اصلی PC FASTER");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setError("");

    if (password.length < 16) {
      setError("رمز عبور باید حداقل ۱۶ کاراکتر باشد.");
      return;
    }
    if (password !== confirm) {
      setError("تکرار رمز عبور مطابقت ندارد.");
      return;
    }

    setBusy(true);
    try {
      // This same-origin path is protected by Cloudflare Access before it is
      // forwarded through the storefront Worker service binding to the API.
      const response = await fetch("/api/v1/admin/bootstrap", {
        method: "POST",
        credentials: "same-origin",
        cache: "no-store",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({ name, email: OWNER_EMAIL, password }),
      });
      const payload = await response.json().catch(() => null) as ApiPayload | null;
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error(payload?.message || "ورود Cloudflare Access برای ایمیل مالک تأیید نشد. صفحه را تازه‌سازی و دوباره وارد شوید.");
        }
        throw new Error(payload?.message || `ساخت حساب مالک ناموفق بود (HTTP ${response.status}).`);
      }
      if (!payload?.success || payload.user?.role !== "super-admin") {
        throw new Error("پاسخ سرور برای ایجاد حساب Super Admin معتبر نیست.");
      }

      setDone(true);
      setPassword("");
      setConfirm("");
    } catch (reason) {
      setError(
        reason instanceof TypeError && /fetch/i.test(reason.message)
          ? "ارتباط امن با سرور برقرار نشد. صفحه را تازه‌سازی کنید و مطمئن شوید ورود Cloudflare Access هنوز فعال است."
          : reason instanceof Error
            ? reason.message
            : "راه‌اندازی حساب مالک ناموفق بود."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div dir="rtl" className="min-h-screen bg-paper py-10 text-ink">
      <Container>
        <div className="mx-auto max-w-2xl rounded-3xl border border-paperline bg-white p-6 shadow-sm sm:p-8">
          <div className="flex items-center gap-3">
            <span className="grid h-12 w-12 place-items-center rounded-2xl bg-accent/10 text-accent">
              <ShieldCheck size={24} />
            </span>
            <div>
              <p className="text-xs font-bold text-accent">PC FASTER / SECURE SETUP</p>
              <h1 className="mt-1 text-2xl font-black">راه‌اندازی مالک فروشگاه</h1>
            </div>
          </div>

          {done ? (
            <div className="mt-7 rounded-2xl bg-emerald-50 p-5 text-emerald-800">
              <CheckCircle2 size={26} />
              <h2 className="mt-3 text-lg font-black">حساب مالک ایجاد شد</h2>
              <p className="mt-2 text-sm leading-7">
                حساب شما با نقش Super Admin ساخته شد. راه‌اندازی اولیه اکنون به‌صورت دائمی قفل شده است.
                رمز عبور فقط به شکل هش امن ذخیره شده است.
              </p>
              <Link to="/admin" className="mt-4 inline-flex rounded-xl bg-accent px-5 py-3 font-bold text-white">
                ورود به پنل مدیریت
              </Link>
            </div>
          ) : (
            <>
              <div className="mt-6 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-sm leading-7 text-emerald-900">
                <b>احراز هویت فعال است:</b> ابتدا Cloudflare برای ایمیل مالک کد یک‌بارمصرف ارسال می‌کند.
                فقط هویت تأییدشدهٔ مالک اجازه ساخت اولین حساب Super Admin را دارد؛ نیازی به واردکردن یا کپی‌کردن توکن راه‌اندازی نیست.
              </div>

              <form onSubmit={submit} className="mt-6 space-y-4">
                <label className="block text-sm font-bold">
                  نام مالک
                  <input
                    required
                    minLength={2}
                    maxLength={120}
                    className="admin-field mt-2 w-full"
                    value={name}
                    onChange={event => setName(event.target.value)}
                    autoComplete="name"
                  />
                </label>

                <label className="block text-sm font-bold">
                  ایمیل حساب مالک
                  <input
                    type="email"
                    readOnly
                    className="admin-field mt-2 w-full bg-paper text-left"
                    value={OWNER_EMAIL}
                    dir="ltr"
                    autoComplete="username"
                  />
                  <small className="mt-1 block font-normal text-ink2">
                    این ایمیل با هویت تأییدشده در Cloudflare Access تطبیق داده می‌شود و قابل تغییر از این فرم نیست.
                  </small>
                </label>

                <label className="block text-sm font-bold">
                  رمز عبور قوی
                  <input
                    type="password"
                    required
                    minLength={16}
                    maxLength={200}
                    autoComplete="new-password"
                    className="admin-field mt-2 w-full"
                    value={password}
                    onChange={event => setPassword(event.target.value)}
                    dir="ltr"
                  />
                  <small className="mt-1 block font-normal text-ink2">
                    حداقل ۱۶ کاراکتر. رمز عبور در سرور با PBKDF2 و salt تصادفی هش می‌شود.
                  </small>
                </label>

                <label className="block text-sm font-bold">
                  تکرار رمز عبور
                  <input
                    type="password"
                    required
                    minLength={16}
                    maxLength={200}
                    autoComplete="new-password"
                    className="admin-field mt-2 w-full"
                    value={confirm}
                    onChange={event => setConfirm(event.target.value)}
                    dir="ltr"
                  />
                </label>

                {error && (
                  <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex h-12 w-full items-center justify-center gap-2 rounded-xl commerce-cta font-extrabold text-white disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {busy ? (
                    <>
                      <LoaderCircle className="animate-spin" size={18} />
                      در حال ایجاد حساب…
                    </>
                  ) : (
                    <>
                      <KeyRound size={17} />
                      ایجاد حساب مالک (Super Admin)
                    </>
                  )}
                </button>
              </form>
            </>
          )}

          <p className="mt-6 text-center text-xs text-ink2">
            این راه‌اندازی فقط برای Preview است. Production تا پایان تست کامل دست‌نخورده باقی می‌ماند.
          </p>
        </div>
      </Container>
    </div>
  );
}
