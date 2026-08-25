export const typeDefs = `
#graphql
# Note: enum values are lowercase here (rather than the usual ALL_CAPS
# convention) so they match the role/status strings already stored in
# data/*.json exactly — no translation layer needed between the two.

enum Role {
  admin
  tl
  user
}

enum TaskStatus {
  assigned
  in_progress
  pending_approval
  approved
  completed
}

enum BreakType {
  lunch
  break
  bathroom
  """
  Not employee-selectable — set automatically when a task enters
  pending_approval and every team lead is on leave, and cleared
  automatically the moment an actual team lead approves it. See
  submitStage1 / approveTask in resolvers.js.
  """
  tl_leave
}

type User {
  username: String!
  role: Role!
  fullName: String
  employeeNumber: String
  email: String
  profileComplete: Boolean!
  createdAt: String!
  "Self-declared PTO/vacation status. Drives greying them out of task-assignment pickers, and — for team leads specifically — auto-pausing tasks waiting on review."
  onLeave: Boolean!
}

type Task {
  id: ID!
  name: String!
  procoreNumber: String
  assignedTo: String
  # Computed on demand by a field resolver — see graphql/resolvers.js.
  # It only runs when a query actually asks for assignedToName.
  assignedToName: String
  status: TaskStatus!
  amount: Float
  successfulConversion: Boolean
  approvedByTL: String
  approvedByName: String
  approvedAt: String
  addedToGCPay: Boolean!
  lienReleaseSigned: Boolean!
  paidByCreditCard: Boolean!
  paidByCheck: Boolean!
  startedAt: String
  submittedAt: String
  completedAt: String
  durationMs: Int
  uploadedAt: String!
  """
  Set while the employee has paused this task for a break; null while it's
  actively running (or before it's started, or after completion). The
  frontend freezes its timer display whenever this is non-null.
  """
  pausedAt: String
  "Which kind of break is currently in progress. Null unless pausedAt is set."
  currentBreakType: BreakType
  "Cumulative time spent on completed breaks so far, in milliseconds. Subtracted from the final duration when the task is completed."
  totalPausedMs: Int!
}

type Completion {
  taskId: ID!
  taskName: String!
  procoreNumber: String
  username: String!
  amount: Float
  successfulConversion: Boolean
  approvedByTL: String
  addedToGCPay: Boolean
  lienReleaseSigned: Boolean
  paidByCreditCard: Boolean
  paidByCheck: Boolean
  startedAt: String
  completedAt: String
  durationMs: Int
}

type InviteResult {
  email: String!
  role: Role!
  expiresAt: String!
  """
  Only set when SMTP isn't configured on the backend — the onboarding link
  itself, so you can test the flow locally without a real mail provider.
  Never populated once real SMTP is configured.
  """
  devPreviewUrl: String
}

type Invite {
  id: ID!
  email: String!
  role: Role!
  createdAt: String!
  expiresAt: String!
}

type InviteInfo {
  email: String!
  role: Role!
}

type PasswordResetResult {
  username: String!
  password: String!
}

type ImportResult {
  imported: Int!
  matched: Int!
}

type AuditLogEntry {
  id: ID!
  timestamp: String!
  "Null for pre-login events where the attempted username didn't match any account."
  actorUsername: String
  actorRole: Role
  "The requester's IP address, if available."
  ip: String
  "A stable machine-readable identifier, e.g. 'task.started', 'auth.login_failed'."
  action: String!
  targetType: String
  targetId: String
  "Human-readable one-line description of what happened."
  summary: String!
  "Extra structured detail as a JSON string, where relevant (e.g. import counts)."
  metadata: String
}

type PublicConfig {
  "Whether GOOGLE_CLIENT_ID is configured on the backend — the frontend only renders the Google sign-in button when this is true."
  googleSignInEnabled: Boolean!
  googleClientId: String
}

input TaskRowInput {
  name: String!
  procoreNumber: String
  employeeNumber: String
}

"""
The machine-only access tier — deliberately much narrower than a real user
session. A key can never do anything a normal login can't, and most
mutations don't accept a key at all; only the handful listed below
(importTasks, and the read_* queries) check for one as an alternative to a
role check. See authorizeRoleOrApiKey in authHelpers.js.
"""
enum ApiKeyScope {
  read_tasks
  read_completions
  read_users
  import_tasks
}

type ApiKey {
  id: ID!
  name: String!
  scopes: [ApiKeyScope!]!
  createdAt: String!
  createdBy: String!
  lastUsedAt: String
  revoked: Boolean!
}

type ApiKeyResult {
  id: ID!
  name: String!
  """
  Only returned once, at creation — only its hash is stored afterward,
  same as invite tokens and password hashes. Copy it now; there's no way
  to retrieve it again later, only to revoke it and create a new one.
  """
  key: String!
  scopes: [ApiKeyScope!]!
}

type Query {
  "The currently logged-in user, resolved from the session cookie. Null if not logged in."
  me: User

  "Public — no login required. Tells the frontend whether to render the Google sign-in button, and with which client ID."
  publicConfig: PublicConfig!

  "Admin or team lead — team leads need this to see who a spreadsheet row's employee number matches when uploading tasks. Also accepts an API key with the read_users scope."
  users: [User!]!
  "Admin only (session). Also accepts an API key with the read_tasks scope."
  allTasks: [Task!]!
  "Admin only (session). Also accepts an API key with the read_completions scope."
  completions: [Completion!]!
  "Admin only: invitations sent but not yet accepted."
  pendingInvites: [Invite!]!
  "Admin only: every non-revoked and revoked API key, for management. Never includes the raw key itself."
  apiKeys: [ApiKey!]!

  "Public — no login required. Used by the onboarding page to show who a link was sent to before they've created an account."
  inviteInfo(token: String!): InviteInfo!

  "The logged-in employee's own tasks."
  myTasks: [Task!]!

  "Team lead only: tasks waiting on their review."
  pendingApproval: [Task!]!
  "Team lead only: tasks this TL has approved."
  approvedByMe: [Task!]!

  """
  Admin or team lead — the two see disjoint slices, not the same list.
  Team leads see only employees' task actions (started/submitted/completed).
  Admins see everything else instead: employee logins, logouts, profile and
  password changes, invite acceptance, plus every admin and team-lead
  action — but not employees' task actions, which are TL-only.
  Most recent entries first. limit defaults to 100, capped at 500.
  Optionally filter to one user's actions.
  """
  auditLog(limit: Int, username: String): [AuditLogEntry!]!
}

type Mutation {
  login(username: String!, password: String!): User!
  """
  Verifies a Google "Sign in with Google" ID token server-side and logs in
  the *existing* account whose email matches the verified Google account.
  Deliberately does not create new accounts — this app stays invite-only;
  Google sign-in is an alternative way to authenticate as someone an admin
  already invited, not a way around that. Disabled (returns an error)
  unless GOOGLE_CLIENT_ID is configured.
  """
  loginWithGoogle(idToken: String!): User!
  logout: Boolean!

  "Admin only. Emails an onboarding link to the given address; the invitee chooses their own username and password when they accept it."
  inviteUser(email: String!, role: Role!): InviteResult!
  "Admin only. Invalidates the previous link and emails a fresh one."
  resendInvite(id: ID!): InviteResult!
  "Admin only. Invalidates an outstanding invite link."
  revokeInvite(id: ID!): Boolean!
  "Admin only. For an existing account that's already been onboarded — returns a one-time temporary password, not stored in plain text."
  resetPassword(username: String!): PasswordResetResult!
  "Admin only. Sets an exact password for an existing account, chosen by the admin rather than randomly generated."
  setUserPassword(username: String!, newPassword: String!): Boolean!
  """
  Admin only. Renames an existing (non-admin) account and cascades the
  change everywhere the old username was referenced — assigned tasks,
  tasks they approved as a TL, and their completion records. Their current
  session is tied to the old username, so they'll need to log in again
  with the new one afterward.
  """
  changeUsername(username: String!, newUsername: String!): User!
  "Admin only."
  removeUser(username: String!): Boolean!

  "Admin only. Creates a scoped API key for machine access — see ApiKeyScope for what a key can be granted."
  createApiKey(name: String!, scopes: [ApiKeyScope!]!): ApiKeyResult!
  "Admin only."
  revokeApiKey(id: ID!): Boolean!

  "Public — no login required. Completes onboarding from an emailed invite link: creates the account (with a self-chosen username/password) and signs them in."
  acceptInvite(token: String!, username: String!, password: String!, fullName: String!, employeeNumber: String!): User!

  "Any authenticated user, first login: fills in name/employee number/email. (Only relevant for accounts created before the email-invite flow existed — acceptInvite covers this for everyone new.)"
  saveProfile(fullName: String!, employeeNumber: String!, email: String!): User!
  "Any authenticated user."
  changePassword(newPassword: String!): Boolean!
  """
  Any authenticated user — changes their own username (self-service, as
  opposed to admin's changeUsername which renames someone else and is
  blocked for admin accounts specifically). Cascades the same way
  changeUsername does, and refreshes the caller's own session to the new
  username so they stay logged in instead of being signed out.
  """
  changeMyUsername(newUsername: String!): User!
  "Any authenticated user — sets their own PTO/vacation leave status."
  setMyStatus(onLeave: Boolean!): User!

  "Admin or team lead: bulk-create tasks from parsed spreadsheet rows, matched to users by employee number."
  importTasks(rows: [TaskRowInput!]!): ImportResult!
  "Admin only. Fails if the task is currently locked (in progress / pending / approved)."
  reassignTask(id: ID!, username: String): Boolean!
  "Admin only. Fails if the task is currently locked."
  deleteTask(id: ID!): Boolean!

  "Employee: begin work on a task. Fails if they already have another active task."
  startTask(id: ID!): Task!
  "Employee: pause the active task's timer for a break. Only valid while actively working (in_progress or approved) and not already paused."
  pauseTask(id: ID!, breakType: BreakType!): Task!
  "Employee: end the current break and resume the task. The elapsed break time is excluded from the final tracked duration."
  resumeTask(id: ID!): Task!
  "Employee: submit amount + conversion result, sending the task to TL review. Fails if the task is currently paused."
  submitStage1(id: ID!, amount: Float!, successfulConversion: Boolean!): Task!
  "Team lead: approve a task that's pending review."
  approveTask(id: ID!): Task!
  "Employee: final checklist. GCPay + lien release are required; at least one payment method is required. Fails if the task is currently paused."
  submitStage2(
    id: ID!
    addedToGCPay: Boolean!
    lienReleaseSigned: Boolean!
    paidByCreditCard: Boolean!
    paidByCheck: Boolean!
  ): Task!
}
`;
