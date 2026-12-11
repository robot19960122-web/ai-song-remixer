export type AccountUser = { email: string; name: string | null; picture: string | null };
export type Account =
  | { status: "loading" }
  | { status: "signed-out"; signInReady: boolean }
  | { status: "signed-in"; user: AccountUser; plan: string; subscription: boolean };

// Free-first visitors use the local tool without an account or a session request.
const localAccount: Account = { status: "signed-out", signInReady: false };

export function accountNow(): Account {
  return localAccount;
}

export function useAccount(): Account {
  return localAccount;
}
