// Carries the e-mail typed on the signup page to the login page. Kept in memory only: an e-mail
// must not end up in the URL (history, logs, shared links).
export interface LoginHandoff {
  email: string;
  /** Open the login page on "Recuperar senha". */
  recovering?: boolean;
}

let handoff: LoginHandoff | null = null;

export const setLoginHandoff = (next: LoginHandoff | null) => {
  handoff = next;
};

export const peekLoginHandoff = () => handoff;
