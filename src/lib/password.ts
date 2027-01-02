export const MIN_PASSWORD = 8;

// Is this password in Have I Been Pwned's list of leaked passwords? Only the
// first 5 characters of its SHA-1 hash are sent. SHA-1 is what that list uses;
// Supabase stores passwords with bcrypt. Returns false if the lookup fails, so
// an outage never blocks a sign-up.
async function isLeaked(password: string): Promise<boolean> {
  try {
    const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(password));
    const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("").toUpperCase();
    const res = await fetch(`https://api.pwnedpasswords.com/range/${hash.slice(0, 5)}`, {
      signal: AbortSignal.timeout(4000),
      referrerPolicy: "no-referrer",
    });
    if (!res.ok) return false;
    const rest = hash.slice(5);
    return (await res.text()).split("\n").some((line) => {
      const [suffix, count] = line.trim().split(":");
      return suffix === rest && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

// For new passwords only. Returns what to tell the user, or null if it's fine.
export async function newPasswordProblem(password: string): Promise<string | null> {
  if (password.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  if (await isLeaked(password))
    return "This password has appeared in a data breach, so it isn't safe to use. Please choose a different one.";
  return null;
}
