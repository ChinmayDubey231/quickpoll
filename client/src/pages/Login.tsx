import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { isAxiosError } from "axios";
import { useReducedMotion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import api from "../utils/api";
import useSlowNotice from "../utils/useSlowNotice";
import Logo from "../components/Logo";
import ThemeButton from "../components/ThemeButton";
import RollingNumber from "../components/motion/RollingNumber";

// Serves both /login and /register (see App.tsx): the card holds both forms
// and slides between them, beside a headline and a sample poll that keeps receiving votes.

// Seeded by the server's demo data (server/src/demo/content.ts)
const DEMO_ACCOUNT = { email: "alice@example.com", password: "password123" };

// Mirrors the minlength on the server's User model
const MIN_PASSWORD = 6;
const EMAIL_RE = /^\S+@\S+\.\S+$/;

// The sample poll beside the form is fake and keeps receiving votes; nothing here talks to the API.
const SAMPLE_QUESTION = "Biggest bottleneck in your dev workflow?";
const SAMPLE_OPTIONS = ["Slow CI/CD pipelines", "Flaky end-to-end tests", "PR review turnaround", "Local environment setup"];
const SAMPLE_START = [18, 14, 9, 6];
const SAMPLE_WEIGHTS = [1.3, 1.05, 0.7, 0.45];

// Segment fill and the label colour that reads on it, per option
const SEGMENTS = [
  { fill: "var(--qp-accent)", ink: "var(--qp-accent-fg)" },
  { fill: "var(--qp-ink)", ink: "var(--qp-bg)" },
  { fill: "color-mix(in oklch, var(--qp-ink) 62%, var(--qp-bg))", ink: "var(--qp-bg)" },
  { fill: "var(--qp-bar)", ink: "var(--qp-ink)" },
];

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-card";

const pickWeighted = (weights: number[]) => {
  let r = Math.random() * weights.reduce((sum, w) => sum + w, 0);
  const index = weights.findIndex((w) => (r -= w) < 0);
  return index === -1 ? weights.length - 1 : index;
};

/* ------------------------------- sample poll ------------------------------- */

function SamplePoll({ className = "" }: { className?: string }) {
  const live = !useReducedMotion();
  const [votes, setVotes] = useState(SAMPLE_START);
  const [lastVote, setLastVote] = useState<{ option: number; id: number } | null>(null);
  const [focus, setFocus] = useState<number | null>(null);

  // A vote every few seconds, skipped while the tab is hidden
  useEffect(() => {
    if (!live) return;
    let timer: number;
    const tick = () => {
      if (!document.hidden) {
        const option = pickWeighted(SAMPLE_WEIGHTS);
        setVotes((v) => v.map((n, i) => (i === option ? n + 1 : n)));
        setLastVote((prev) => ({ option, id: (prev?.id ?? 0) + 1 }));
      }
      timer = window.setTimeout(tick, 2600 + Math.random() * 2600);
    };
    timer = window.setTimeout(tick, 2200);
    return () => window.clearTimeout(timer);
  }, [live]);

  const total = votes.reduce((sum, n) => sum + n, 0);
  const pcts = votes.map((n) => Math.round((n / total) * 100));
  const dimmed = (i: number) => focus !== null && focus !== i;

  return (
    <figure className={`flex max-w-[680px] flex-col gap-4 border-t-2 border-qp-ink pt-5 ${className}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-lg font-bold tracking-[-0.02em] sm:text-[21px]">{SAMPLE_QUESTION}</p>
        <p className="flex items-center gap-2 text-sm text-qp-muted">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-qp-accent motion-safe:animate-qp-pulse" />
          <span>
            <RollingNumber value={total} className="font-semibold text-qp-ink" /> votes
          </span>
        </p>
      </div>

      <div aria-hidden="true" className="flex h-14 gap-[3px] overflow-hidden rounded-[14px] sm:h-[68px] motion-safe:animate-qp-wipe">
        {votes.map((n, i) => (
          <span
            key={SAMPLE_OPTIONS[i]}
            className="flex min-w-0 items-center overflow-hidden px-3.5 [transition:flex-grow_.9s_cubic-bezier(.23,1,.32,1),opacity_.22s] motion-reduce:transition-none"
            style={{ flexGrow: n, flexBasis: 0, background: SEGMENTS[i].fill, opacity: dimmed(i) ? 0.28 : 1 }}
          >
            {pcts[i] >= 19 && (
              <span className="text-base font-bold tabular-nums sm:text-[17px]" style={{ color: SEGMENTS[i].ink }}>
                {pcts[i]}%
              </span>
            )}
          </span>
        ))}
      </div>

      <div role="group" aria-label="Sample results by option" className="grid grid-cols-2 gap-x-3 gap-y-1">
        {SAMPLE_OPTIONS.map((label, i) => (
          <button
            key={label}
            type="button"
            aria-pressed={focus === i}
            onClick={() => setFocus((f) => (f === i ? null : i))}
            className={`flex items-start gap-3 rounded-xl px-3 py-2.5 text-left [transition:background-color_.15s,opacity_.2s,transform_.16s_cubic-bezier(.23,1,.32,1)] active:scale-[.98] [@media(hover:hover)]:hover:bg-qp-track ${
              focus === i ? "bg-qp-track" : ""
            } ${dimmed(i) ? "opacity-55" : ""} ${focusRing} focus-visible:ring-offset-qp-bg`}
          >
            <span aria-hidden="true" className="mt-2 h-3.5 w-3.5 shrink-0 rounded" style={{ background: SEGMENTS[i].fill }} />
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="flex items-baseline gap-2">
                <span className="text-2xl font-semibold tabular-nums tracking-[-0.02em]">{pcts[i]}%</span>
                <span className="flex gap-1.5 text-[13px] tabular-nums text-qp-muted">
                  {lastVote?.option === i && (
                    <span key={lastVote.id} aria-hidden="true" className="text-qp-accent-ink animate-qp-plus">
                      +1
                    </span>
                  )}
                  {votes[i]} votes
                </span>
              </span>
              <span className="text-[15px] text-qp-muted">{label}</span>
            </span>
          </button>
        ))}
      </div>

      <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm text-qp-muted">
        <span>Sample poll · single choice</span>
        <Link to="/discover" className={`rounded text-[15px] font-semibold text-qp-accent-ink hover:underline ${focusRing} focus-visible:ring-offset-qp-bg`}>
          Vote on a public poll, no account needed →
        </Link>
      </figcaption>
    </figure>
  );
}

/* ------------------------------- form building ------------------------------ */

type FieldName = "name" | "email" | "password";

interface FormError {
  message: string;
  fields: FieldName[];
}

// Error message plus a brief shake of the fields whenever a new one lands
function useFormError() {
  const [error, setError] = useState<FormError | null>(null);
  const [shaking, setShaking] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const fail = useCallback((message: string, fields: FieldName[] = []) => {
    setError({ message, fields });
    setShaking(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setShaking(false), 420);
  }, []);

  const clear = useCallback(() => setError(null), []);

  return { error, shaking, fail, clear };
}

const errorMessage = (err: unknown, fallback: string): string => {
  if (!isAxiosError(err)) return fallback;
  if (!err.response) return "Can't reach the server — it may be waking up. Try again in a few seconds.";
  return err.response.data?.message || fallback;
};

const errorStatus = (err: unknown) => (isAxiosError(err) ? err.response?.status : undefined);

// Focus the first field when a form slides in, but not on first load
function useFocusOnActivate(active: boolean, ref: RefObject<HTMLInputElement | null>) {
  const wasActive = useRef(active);
  useEffect(() => {
    if (active && !wasActive.current) ref.current?.focus({ preventScroll: true });
    wasActive.current = active;
  }, [active, ref]);
}

// The two forms share one grid cell so the card keeps the taller one's height.
// The entering form turns visible at once; the leaving one hides only after it has faded out.
const panelClass = (active: boolean, exitTo: "left" | "right") =>
  `col-start-1 row-start-1 flex flex-col motion-reduce:transition-none ${
    active
      ? "visible opacity-100 [transition:opacity_.35s_ease,transform_.5s_cubic-bezier(.2,.8,.2,1),visibility_0s]"
      : `invisible opacity-0 ${exitTo === "left" ? "-translate-x-7" : "translate-x-7"} [transition:opacity_.35s_ease,transform_.5s_cubic-bezier(.2,.8,.2,1),visibility_0s_.5s]`
  }`;

interface FieldProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "className"> {
  id: string;
  label: string;
  invalid?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  trailing?: ReactNode;
  hint?: ReactNode;
}

function Field({ id, label, invalid, inputRef, trailing, hint, ...input }: FieldProps) {
  return (
    <div className="flex flex-col gap-2 short:gap-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          ref={inputRef}
          aria-invalid={invalid || undefined}
          {...input}
          className={`h-12 w-full rounded-[10px] border short:h-11 bg-qp-field px-3.5 text-base text-qp-ink outline-none [transition:border-color_.2s,box-shadow_.2s] placeholder:text-qp-muted placeholder:opacity-75 focus:border-qp-accent focus:shadow-[0_0_0_3px_var(--qp-ring)] ${
            trailing ? "pr-[72px]" : ""
          } ${invalid ? "border-qp-error" : "border-qp-fieldline"}`}
        />
        {trailing}
      </div>
      {hint}
    </div>
  );
}

function RevealButton({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "Hide password" : "Show password"}
      className={`absolute right-1 top-1 h-10 rounded-lg px-3 short:h-9 text-sm font-medium text-qp-muted hover:text-qp-ink ${focusRing}`}
    >
      {shown ? "Hide" : "Show"}
    </button>
  );
}

function SlowNotice({ slow }: { slow: boolean }) {
  return (
    <p role="status" aria-live="polite" className={`text-center text-[13px] text-qp-muted ${slow ? "mt-2.5" : "sr-only"}`}>
      {slow ? "The server was asleep and is starting up. This can take up to a minute the first time." : ""}
    </p>
  );
}

function SubmitButton({ busy, loading, children }: { busy: boolean; loading: boolean; children: ReactNode }) {
  return (
    <button
      type="submit"
      disabled={busy}
      className={`mt-6 flex h-12 items-center justify-center gap-2.5 rounded-[10px] short:mt-5 short:h-11 bg-qp-accent text-base font-semibold text-qp-accent-fg [transition:filter_.2s,transform_.12s] enabled:hover:brightness-110 enabled:active:scale-[.985] disabled:cursor-default ${focusRing}`}
    >
      {loading && (
        <span aria-hidden="true" className="h-[15px] w-[15px] animate-spin rounded-full border-2 border-current border-r-transparent" />
      )}
      <span>{children}</span>
    </button>
  );
}

function FormErrorText({ id, error }: { id: string; error: FormError | null }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className="mt-3.5 text-sm text-qp-error">
      {error.message}
    </p>
  );
}

function SwitchLink({ to, prompt, children }: { to: string; prompt: string; children: ReactNode }) {
  return (
    <p className="mt-5 text-center text-sm text-qp-muted short:mt-4">
      {prompt}{" "}
      <Link to={to} className={`rounded font-medium text-qp-accent-ink hover:underline ${focusRing}`}>
        {children}
      </Link>
    </p>
  );
}

/* ---------------------------------- sign in --------------------------------- */

function SignInForm({ active }: { active: boolean }) {
  const { login } = useAuth();
  const navigate = useNavigate();
  const reduceMotion = useReducedMotion();
  const [form, setForm] = useState({ email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [status, setStatus] = useState<"idle" | "typing" | "loading">("idle");
  const { error, shaking, fail, clear } = useFormError();
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const timers = useRef<number[]>([]);

  useFocusOnActivate(active, emailRef);
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), []);

  const busy = status !== "idle";
  const slow = useSlowNotice(status === "loading");
  const invalid = (field: FieldName) => !!error?.fields.includes(field);
  const describedBy = (field: FieldName) => (invalid(field) ? "signin-error" : undefined);

  const update = (field: "email" | "password") => (e: ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    clear();
  };

  const signIn = async (email: string, password: string) => {
    clear();
    setStatus("loading");
    try {
      await login(email, password);
      navigate("/dashboard");
    } catch (err) {
      setStatus("idle");
      fail(errorMessage(err, "Sign in failed."), errorStatus(err) === 401 ? ["email", "password"] : []);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const email = form.email.trim();
    if (!EMAIL_RE.test(email)) {
      fail("Enter a valid email address.", ["email"]);
      emailRef.current?.focus();
      return;
    }
    if (!form.password) {
      fail("Enter your password.", ["password"]);
      passwordRef.current?.focus();
      return;
    }
    signIn(email, form.password);
  };

  // Types the demo credentials into the form so it's clear what's happening, then signs in
  const handleDemo = () => {
    if (busy) return;
    clear();
    if (reduceMotion) {
      setForm(DEMO_ACCOUNT);
      signIn(DEMO_ACCOUNT.email, DEMO_ACCOUNT.password);
      return;
    }
    setStatus("typing");
    setForm({ email: "", password: "" });
    const later = (fn: () => void, ms: number) => timers.current.push(window.setTimeout(fn, ms));
    const type = (field: "email" | "password", text: string, done: () => void) => {
      let n = 0;
      const step = () => {
        n += 1;
        setForm((f) => ({ ...f, [field]: text.slice(0, n) }));
        if (n < text.length) later(step, 32);
        else later(done, 160);
      };
      step();
    };
    type("email", DEMO_ACCOUNT.email, () =>
      type("password", DEMO_ACCOUNT.password, () => signIn(DEMO_ACCOUNT.email, DEMO_ACCOUNT.password))
    );
  };

  return (
    <form noValidate onSubmit={handleSubmit} aria-busy={busy} inert={!active} className={panelClass(active, "left")}>
      <h2 className="text-[30px] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[34px]">Welcome back</h2>
      <p className="mt-2 text-base leading-snug text-qp-muted">Sign in to see your polls and their results.</p>

      <button
        type="button"
        onClick={handleDemo}
        disabled={busy}
        className={`group mt-6 flex h-[60px] items-center gap-3 rounded-[14px] bg-qp-ink pl-2.5 pr-4 text-left text-qp-bg [transition:transform_.16s_cubic-bezier(.23,1,.32,1),opacity_.2s] enabled:active:scale-[.98] disabled:cursor-default disabled:opacity-80 short:mt-5 ${focusRing}`}
      >
        <span aria-hidden="true" className="grid h-10 w-10 shrink-0 place-items-center rounded-[10px] bg-qp-accent text-sm font-extrabold text-qp-accent-fg">
          AJ
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-base font-bold">Try the demo account</span>
          <span className="truncate text-[13px] opacity-70">
            {status === "typing" ? "Filling in the demo details" : "Signs you in as Alice Johnson"}
          </span>
        </span>
        <svg width="18" height="18" viewBox="0 0 16 16" fill="none" stroke="var(--qp-accent)" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="shrink-0 [transition:transform_.2s_cubic-bezier(.23,1,.32,1)] [@media(hover:hover)]:group-enabled:group-hover:translate-x-[3px]">
          <path d="M3 8h10M9 4l4 4-4 4" />
        </svg>
      </button>

      <div aria-hidden="true" className="mt-5 flex items-center gap-3.5 text-[13px] text-qp-muted short:mt-4">
        <span className="h-px flex-1 bg-qp-line" />
        or with your email
        <span className="h-px flex-1 bg-qp-line" />
      </div>

      <div className={`mt-5 flex flex-col gap-4 short:mt-4 short:gap-3 ${shaking ? "motion-safe:animate-qp-shake" : ""}`}>
        <Field
          id="signin-email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={form.email}
          onChange={update("email")}
          readOnly={busy}
          inputRef={emailRef}
          invalid={invalid("email")}
          aria-describedby={describedBy("email")}
        />
        <Field
          id="signin-password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          value={form.password}
          onChange={update("password")}
          readOnly={busy}
          inputRef={passwordRef}
          invalid={invalid("password")}
          aria-describedby={describedBy("password")}
          trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((s) => !s)} />}
        />
      </div>

      <FormErrorText id="signin-error" error={error} />

      <SubmitButton busy={busy} loading={status === "loading"}>
        {status === "loading" ? (slow ? "Waking up the server" : "Signing in") : "Sign in"}
      </SubmitButton>
      <SlowNotice slow={slow} />

      <SwitchLink to="/register" prompt="New to QuickPoll?">
        Create an account
      </SwitchLink>
    </form>
  );
}

/* ---------------------------------- sign up --------------------------------- */

function SignUpForm({ active }: { active: boolean }) {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const { error, shaking, fail, clear } = useFormError();
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useFocusOnActivate(active, nameRef);

  const invalid = (field: FieldName) => !!error?.fields.includes(field);
  const describedBy = (field: FieldName) => (invalid(field) ? "signup-error" : undefined);
  const passwordOk = form.password.length >= MIN_PASSWORD;
  const slow = useSlowNotice(loading);

  const update = (field: FieldName) => (e: ChangeEvent<HTMLInputElement>) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    clear();
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (loading) return;
    const name = form.name.trim();
    const email = form.email.trim();
    if (!name) {
      fail("Enter your name.", ["name"]);
      nameRef.current?.focus();
      return;
    }
    if (!EMAIL_RE.test(email)) {
      fail("Enter a valid email address.", ["email"]);
      emailRef.current?.focus();
      return;
    }
    if (!passwordOk) {
      fail(`Use at least ${MIN_PASSWORD} characters for your password.`, ["password"]);
      passwordRef.current?.focus();
      return;
    }

    clear();
    setLoading(true);
    try {
      await register(name, email, form.password);
      navigate("/dashboard");
    } catch (err) {
      setLoading(false);
      fail(errorMessage(err, "Couldn't create your account."), errorStatus(err) === 409 ? ["email"] : []);
    }
  };

  return (
    <form noValidate onSubmit={handleSubmit} aria-busy={loading} inert={!active} className={panelClass(active, "right")}>
      <h2 className="text-[30px] font-extrabold leading-[1.05] tracking-[-0.035em] sm:text-[34px]">Create your account</h2>
      <p className="mt-2 text-base leading-snug text-qp-muted">Make a poll, share the link, watch it fill up.</p>

      <div className={`mt-7 flex flex-col gap-4 short:mt-5 short:gap-3 ${shaking ? "motion-safe:animate-qp-shake" : ""}`}>
        <Field
          id="signup-name"
          label="Name"
          type="text"
          autoComplete="name"
          placeholder="Alex Morgan"
          value={form.name}
          onChange={update("name")}
          readOnly={loading}
          inputRef={nameRef}
          invalid={invalid("name")}
          aria-describedby={describedBy("name")}
        />
        <Field
          id="signup-email"
          label="Email"
          type="email"
          autoComplete="email"
          placeholder="you@company.com"
          value={form.email}
          onChange={update("email")}
          readOnly={loading}
          inputRef={emailRef}
          invalid={invalid("email")}
          aria-describedby={describedBy("email")}
        />
        <Field
          id="signup-password"
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          value={form.password}
          onChange={update("password")}
          readOnly={loading}
          inputRef={passwordRef}
          invalid={invalid("password")}
          aria-describedby={["signup-password-hint", describedBy("password")].filter(Boolean).join(" ")}
          trailing={<RevealButton shown={showPassword} onToggle={() => setShowPassword((s) => !s)} />}
          hint={
            <div
              id="signup-password-hint"
              className={`flex items-center gap-1.5 text-[13px] [transition:color_.3s] ${passwordOk ? "text-qp-accent-ink" : "text-qp-muted"}`}
            >
              {passwordOk && (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M20 6 9 17l-5-5" />
                </svg>
              )}
              At least {MIN_PASSWORD} characters
            </div>
          }
        />
      </div>

      <FormErrorText id="signup-error" error={error} />

      <SubmitButton busy={loading} loading={loading}>
        {loading ? (slow ? "Waking up the server" : "Creating account") : "Create account"}
      </SubmitButton>
      <SlowNotice slow={slow} />

      <SwitchLink to="/login" prompt="Already have an account?">
        Sign in
      </SwitchLink>
    </form>
  );
}

/* ----------------------------------- page ----------------------------------- */

export default function Login() {
  const { pathname } = useLocation();
  const signingUp = pathname === "/register";

  // The API host sleeps when idle (Render free tier); ping it on page load so
  // it's awake by the time the visitor submits.
  useEffect(() => {
    api.get("/health").catch(() => {});
  }, []);

  return (
    // dvh rather than vh: on phones 100vh is taller than the visible area, which alone made the page scroll
    <div className="qp-ui flex min-h-dvh flex-col bg-qp-bg font-brand text-qp-ink">
      <header className="flex items-center justify-between gap-4 px-5 py-4 sm:px-8 lg:px-14 lg:py-6 short:py-3 motion-safe:animate-qp-in">
        <div className="flex items-center gap-2.5">
          <Logo size={32} />
          <span className="text-xl font-extrabold tracking-[-0.01em]">QuickPoll</span>
        </div>
        <nav aria-label="Site" className="flex items-center gap-1.5">
          <Link
            to="/discover"
            className={`inline-flex h-10 items-center rounded-full px-3.5 text-[15px] font-semibold hover:bg-qp-track ${focusRing} focus-visible:ring-offset-qp-bg`}
          >
            <span className="sm:hidden">Public polls</span>
            <span className="hidden sm:inline">Browse public polls</span>
          </Link>
          <ThemeButton />
        </nav>
      </header>

      {/* One column on phones (headline, form, sample poll); from lg the form
          sits in its own column beside the headline and the sample poll */}
      <main className="grid flex-1 content-center items-center gap-x-20 gap-y-9 px-5 pb-10 pt-2 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(380px,440px)] lg:gap-y-9 lg:px-14 short:gap-y-6 short:pb-6">
        <h1
          style={{ animationDelay: "80ms" }}
          className="text-[clamp(44px,6vw,86px)] font-extrabold leading-[0.95] tracking-[-0.05em] [text-wrap:balance] lg:col-start-1 lg:row-start-1 lg:self-end short:text-[clamp(44px,5.2vw,72px)] motion-safe:animate-qp-in"
        >
          Ask a question.
          <br />
          Watch the answers{" "}
          <span className="-mx-1 px-1 [background:linear-gradient(transparent_60%,color-mix(in_oklch,var(--qp-accent)_38%,var(--qp-bg))_60%,color-mix(in_oklch,var(--qp-accent)_38%,var(--qp-bg))_92%,transparent_92%)]">
            arrive.
          </span>
        </h1>

        <section
          aria-label={signingUp ? "Create your account" : "Sign in"}
          style={{ animationDelay: "180ms" }}
          className="w-full max-w-[440px] justify-self-center rounded-[24px] border border-qp-line bg-qp-card px-6 py-7 shadow-[var(--qp-shadow)] sm:p-9 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:justify-self-stretch short:py-6 motion-safe:animate-qp-in"
        >
          <div className="grid">
            <SignInForm active={!signingUp} />
            <SignUpForm active={signingUp} />
          </div>
        </section>

        <SamplePoll className="w-full lg:col-start-1 lg:row-start-2 lg:self-start" />
      </main>

      <footer className="mx-5 flex flex-wrap justify-between gap-x-6 gap-y-2 border-t border-qp-line pb-6 pt-4 text-sm text-qp-muted sm:mx-8 lg:mx-14">
        <span className="hidden sm:inline">Single, pick-any &amp; ranked ballots · Share by link or QR · Results update live</span>
        <span>
          Built with React, Socket.io, Redis &amp; MongoDB ·{" "}
          <a
            href="https://github.com/ChinmayDubey231/quickpoll"
            className={`rounded font-semibold text-qp-accent-ink hover:underline ${focusRing} focus-visible:ring-offset-qp-bg`}
          >
            Source on GitHub
          </a>
        </span>
      </footer>
    </div>
  );
}
