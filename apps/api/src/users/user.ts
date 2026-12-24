export interface User {
  id: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

/** The `users` columns behind a `User`, for `select`: the password hash stays unread. */
export const USER_FIELDS = ['id', 'email', 'emailVerified', 'name'] as const;
