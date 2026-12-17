// The shapes the API returns. The web app imports these, so both sides agree.

/** A user as shown to themselves. Never contains the password hash. */
export type PublicUser = {
  id: string;
  email: string;
  username: string;
  displayName: string;
};
