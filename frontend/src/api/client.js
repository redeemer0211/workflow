// A deliberately thin GraphQL client — just fetch() posting
// { query, variables } to a single /graphql endpoint. No Apollo Client,
// no cache: every api.* call below is one query or mutation string plus
// its variables, which is really all GraphQL *is* on the wire. Once this
// clicks, tools like Apollo Client / urql just add caching and React
// hooks on top of the same idea.

const ENDPOINT = 'https://workflow-delta-rouge.vercel.app/backend/api/graphql';

async function gqlRequest(query, variables) {
  const res = await fetch(ENDPOINT, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (json.errors && json.errors.length) {
    throw new Error(json.errors[0].message);
  }
  return json.data;
}

// Fragments — reusable field selections, spread into whichever query or
// mutation needs them with `...UserFields` / `...TaskFields`.
const USER_FRAGMENT = `
  fragment UserFields on User {
    username
    role
    fullName
    employeeNumber
    email
    profileComplete
    createdAt
    onLeave
  }
`;

const TASK_FRAGMENT = `
  fragment TaskFields on Task {
    id
    name
    procoreNumber
    assignedTo
    assignedToName
    status
    amount
    successfulConversion
    approvedByTL
    approvedByName
    approvedAt
    addedToGCPay
    lienReleaseSigned
    paidByCreditCard
    paidByCheck
    startedAt
    submittedAt
    completedAt
    durationMs
    uploadedAt
    pausedAt
    currentBreakType
    totalPausedMs
  }
`;

export const api = {
  // --- auth ---
  me: () =>
    gqlRequest(`${USER_FRAGMENT} query Me { me { ...UserFields } }`).then((d) => ({ user: d.me })),

  login: (username, password) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation Login($username: String!, $password: String!) {
         login(username: $username, password: $password) { ...UserFields }
       }`,
      { username, password }
    ).then((d) => ({ user: d.login })),

  loginWithGoogle: (idToken) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation LoginWithGoogle($idToken: String!) {
         loginWithGoogle(idToken: $idToken) { ...UserFields }
       }`,
      { idToken }
    ).then((d) => ({ user: d.loginWithGoogle })),

  publicConfig: () =>
    gqlRequest(`query PublicConfig { publicConfig { googleSignInEnabled googleClientId } }`).then(
      (d) => d.publicConfig
    ),

  logout: () => gqlRequest(`mutation { logout }`).then((d) => ({ ok: d.logout })),

  // --- users ---
  listUsers: () =>
    gqlRequest(`${USER_FRAGMENT} query Users { users { ...UserFields } }`).then((d) => ({ users: d.users })),

  invite: (email, role) =>
    gqlRequest(
      `mutation Invite($email: String!, $role: Role!) {
         inviteUser(email: $email, role: $role) { email role expiresAt devPreviewUrl }
       }`,
      { email, role }
    ).then((d) => d.inviteUser),

  pendingInvites: () =>
    gqlRequest(`query PendingInvites { pendingInvites { id email role createdAt expiresAt } }`).then((d) => ({
      invites: d.pendingInvites,
    })),

  resendInvite: (id) =>
    gqlRequest(
      `mutation ResendInvite($id: ID!) { resendInvite(id: $id) { email role expiresAt devPreviewUrl } }`,
      { id }
    ).then((d) => d.resendInvite),

  revokeInvite: (id) =>
    gqlRequest(`mutation RevokeInvite($id: ID!) { revokeInvite(id: $id) }`, { id }).then((d) => ({
      ok: d.revokeInvite,
    })),

  inviteInfo: (token) =>
    gqlRequest(`query InviteInfo($token: String!) { inviteInfo(token: $token) { email role } }`, { token }).then(
      (d) => d.inviteInfo
    ),

  acceptInvite: (fields) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation AcceptInvite(
         $token: String!
         $username: String!
         $password: String!
         $fullName: String!
         $employeeNumber: String!
       ) {
         acceptInvite(
           token: $token
           username: $username
           password: $password
           fullName: $fullName
           employeeNumber: $employeeNumber
         ) { ...UserFields }
       }`,
      fields
    ).then((d) => ({ user: d.acceptInvite })),

  resetPassword: (username) =>
    gqlRequest(
      `mutation ResetPassword($username: String!) {
         resetPassword(username: $username) { username password }
       }`,
      { username }
    ).then((d) => d.resetPassword),

  setUserPassword: (username, newPassword) =>
    gqlRequest(
      `mutation SetUserPassword($username: String!, $newPassword: String!) {
         setUserPassword(username: $username, newPassword: $newPassword)
       }`,
      { username, newPassword }
    ).then((d) => ({ ok: d.setUserPassword })),

  changeUsername: (username, newUsername) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation ChangeUsername($username: String!, $newUsername: String!) {
         changeUsername(username: $username, newUsername: $newUsername) { ...UserFields }
       }`,
      { username, newUsername }
    ).then((d) => ({ user: d.changeUsername })),

  removeUser: (username) =>
    gqlRequest(`mutation RemoveUser($username: String!) { removeUser(username: $username) }`, { username }).then(
      (d) => ({ ok: d.removeUser })
    ),

  // --- API keys ---
  apiKeys: () =>
    gqlRequest(
      `query ApiKeys { apiKeys { id name scopes createdAt createdBy lastUsedAt revoked } }`
    ).then((d) => ({ keys: d.apiKeys })),

  createApiKey: (name, scopes) =>
    gqlRequest(
      `mutation CreateApiKey($name: String!, $scopes: [ApiKeyScope!]!) {
         createApiKey(name: $name, scopes: $scopes) { id name key scopes }
       }`,
      { name, scopes }
    ).then((d) => d.createApiKey),

  revokeApiKey: (id) =>
    gqlRequest(`mutation RevokeApiKey($id: ID!) { revokeApiKey(id: $id) }`, { id }).then((d) => ({
      ok: d.revokeApiKey,
    })),

  saveProfile: (fields) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation SaveProfile($fullName: String!, $employeeNumber: String!, $email: String!) {
         saveProfile(fullName: $fullName, employeeNumber: $employeeNumber, email: $email) { ...UserFields }
       }`,
      fields
    ).then((d) => ({ user: d.saveProfile })),

  changePassword: (newPassword) =>
    gqlRequest(`mutation ChangePassword($newPassword: String!) { changePassword(newPassword: $newPassword) }`, {
      newPassword,
    }).then((d) => ({ ok: d.changePassword })),

  changeMyUsername: (newUsername) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation ChangeMyUsername($newUsername: String!) {
         changeMyUsername(newUsername: $newUsername) { ...UserFields }
       }`,
      { newUsername }
    ).then((d) => ({ user: d.changeMyUsername })),

  setMyStatus: (onLeave) =>
    gqlRequest(
      `${USER_FRAGMENT}
       mutation SetMyStatus($onLeave: Boolean!) {
         setMyStatus(onLeave: $onLeave) { ...UserFields }
       }`,
      { onLeave }
    ).then((d) => ({ user: d.setMyStatus })),

  // --- tasks ---
  allTasks: () =>
    gqlRequest(`${TASK_FRAGMENT} query AllTasks { allTasks { ...TaskFields } }`).then((d) => ({ tasks: d.allTasks })),

  myTasks: () =>
    gqlRequest(`${TASK_FRAGMENT} query MyTasks { myTasks { ...TaskFields } }`).then((d) => ({ tasks: d.myTasks })),

  pendingApproval: () =>
    gqlRequest(`${TASK_FRAGMENT} query PendingApproval { pendingApproval { ...TaskFields } }`).then((d) => ({
      tasks: d.pendingApproval,
    })),

  approvedByMe: () =>
    gqlRequest(`${TASK_FRAGMENT} query ApprovedByMe { approvedByMe { ...TaskFields } }`).then((d) => ({
      tasks: d.approvedByMe,
    })),

  importTasks: (rows) =>
    gqlRequest(
      `mutation ImportTasks($rows: [TaskRowInput!]!) {
         importTasks(rows: $rows) { imported matched }
       }`,
      { rows }
    ).then((d) => d.importTasks),

  reassignTask: (id, username) =>
    gqlRequest(
      `mutation ReassignTask($id: ID!, $username: String) { reassignTask(id: $id, username: $username) }`,
      { id, username: username || null }
    ).then((d) => ({ ok: d.reassignTask })),

  deleteTask: (id) =>
    gqlRequest(`mutation DeleteTask($id: ID!) { deleteTask(id: $id) }`, { id }).then((d) => ({ ok: d.deleteTask })),

  startTask: (id) =>
    gqlRequest(`${TASK_FRAGMENT} mutation StartTask($id: ID!) { startTask(id: $id) { ...TaskFields } }`, { id }).then(
      (d) => ({ task: d.startTask })
    ),

  pauseTask: (id, breakType) =>
    gqlRequest(
      `${TASK_FRAGMENT} mutation PauseTask($id: ID!, $breakType: BreakType!) {
         pauseTask(id: $id, breakType: $breakType) { ...TaskFields }
       }`,
      { id, breakType }
    ).then((d) => ({ task: d.pauseTask })),

  resumeTask: (id) =>
    gqlRequest(`${TASK_FRAGMENT} mutation ResumeTask($id: ID!) { resumeTask(id: $id) { ...TaskFields } }`, { id }).then(
      (d) => ({ task: d.resumeTask })
    ),

  submitStage1: (id, amount, successfulConversion) =>
    gqlRequest(
      `${TASK_FRAGMENT}
       mutation SubmitStage1($id: ID!, $amount: Float!, $successfulConversion: Boolean!) {
         submitStage1(id: $id, amount: $amount, successfulConversion: $successfulConversion) { ...TaskFields }
       }`,
      { id, amount, successfulConversion }
    ).then((d) => ({ task: d.submitStage1 })),

  approveTask: (id) =>
    gqlRequest(`${TASK_FRAGMENT} mutation ApproveTask($id: ID!) { approveTask(id: $id) { ...TaskFields } }`, {
      id,
    }).then((d) => ({ task: d.approveTask })),

  submitStage2: (id, fields) =>
    gqlRequest(
      `${TASK_FRAGMENT}
       mutation SubmitStage2(
         $id: ID!
         $addedToGCPay: Boolean!
         $lienReleaseSigned: Boolean!
         $paidByCreditCard: Boolean!
         $paidByCheck: Boolean!
       ) {
         submitStage2(
           id: $id
           addedToGCPay: $addedToGCPay
           lienReleaseSigned: $lienReleaseSigned
           paidByCreditCard: $paidByCreditCard
           paidByCheck: $paidByCheck
         ) { ...TaskFields }
       }`,
      { id, ...fields }
    ).then((d) => ({ task: d.submitStage2 })),

  // --- completions ---
  completions: () =>
    gqlRequest(
      `query Completions {
         completions {
           taskId taskName procoreNumber username amount successfulConversion approvedByTL
           addedToGCPay lienReleaseSigned paidByCreditCard paidByCheck startedAt completedAt durationMs
         }
       }`
    ).then((d) => ({ completions: d.completions })),

  // --- audit log ---
  auditLog: (limit, username) =>
    gqlRequest(
      `query AuditLog($limit: Int, $username: String) {
         auditLog(limit: $limit, username: $username) {
           id timestamp actorUsername actorRole ip action targetType targetId summary metadata
         }
       }`,
      { limit: limit || 200, username: username || null }
    ).then((d) => ({ entries: d.auditLog })),
};
